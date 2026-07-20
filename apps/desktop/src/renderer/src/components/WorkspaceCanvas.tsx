import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  applyEdgeChanges, applyNodeChanges, Background, BackgroundVariant, ConnectionMode, Controls, getSmoothStepPath, MiniMap, ReactFlow, type Connection, type ConnectionLineComponentProps, type Edge, type EdgeChange, type Node, type NodeChange, type ReactFlowInstance, type Viewport
} from '@xyflow/react'
import { FileText, FolderOpen, FolderTree, GitBranch, GitMerge, LayoutTemplate, MonitorPlay, Play, ShieldCheck, Square, TerminalSquare, Workflow } from 'lucide-react'
import type { CanvasEdgeRecord, CanvasNodeRecord, EdgeKind, NodeKind, WorkflowPreflightReport } from '@workshop/shared'
import { useAppStore } from '../store'
import { AgentNode } from './nodes/AgentNode'
import { PreviewNode } from './nodes/PreviewNode'
import { FilesNode } from './nodes/FilesNode'
import { NoteNode } from './nodes/NoteNode'
import { ApprovalNode, JoinNode } from './nodes/ControlNodes'
import { PublishPanel } from './PublishPanel'
import { PreflightPanel } from './PreflightPanel'
import { RunInspector } from './RunInspector'
import { NodeInspector } from './NodeInspector'
import { TemplatePicker } from './TemplatePicker'
import { ErrorToast } from '../App'
import { toFlowEdge, toFlowNode } from './canvas-mappers'
import { createWorkflowTemplate, type WorkflowTemplateId } from '../workflow-templates'

const nodeTypes = { agent: AgentNode, preview: PreviewNode, files: FilesNode, note: NoteNode, approval: ApprovalNode, join: JoinNode }

export function WorkspaceCanvas(): React.JSX.Element {
  const workspace = useAppStore((state) => state.workspace)!
  const patchWorkspace = useAppStore((state) => state.patchWorkspace)
  const save = useAppStore((state) => state.save)
  const chooseWorkspace = useAppStore((state) => state.chooseWorkspace)
  const runWorkflow = useAppStore((state) => state.runWorkflow)
  const cancelWorkflow = useAppStore((state) => state.cancelWorkflow)
  const saveState = useAppStore((state) => state.saveState)
  const busy = useAppStore((state) => state.busy)
  const error = useAppStore((state) => state.error)
  const clearError = useAppStore((state) => state.clearError)
  const activeRun = useAppStore((state) => state.activeRun)
  const nodeRunStatus = useAppStore((state) => state.nodeRunStatus)
  const workspaceScope = useAppStore((state) => state.workspaceScope)
  const setWorkspaceScope = useAppStore((state) => state.setWorkspaceScope)
  const pendingPort = useAppStore((state) => state.pendingPort)
  const finishPortDrag = useAppStore((state) => state.finishPortDrag)
  const cancelPendingPort = useAppStore((state) => state.cancelPendingPort)
  const [publishOpen, setPublishOpen] = useState(false)
  const [preflight, setPreflight] = useState<WorkflowPreflightReport | null>(null)
  const [checkingPreflight, setCheckingPreflight] = useState(false)
  const [preflightError, setPreflightError] = useState('')
  const [templatesOpen, setTemplatesOpen] = useState(false)
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null)
  const [connectMenu, setConnectMenu] = useState<{ sourceId: string; x: number; y: number } | null>(null)
  const [nodes, setNodes] = useState<Node[]>(() => workspace.nodes.map(toFlowNode))
  const [edges, setEdges] = useState<Edge[]>(() => workspace.edges.map(toFlowEdge))
  const saveTimer = useRef<number | null>(null)
  const flowRef = useRef<ReactFlowInstance | null>(null)
  const selectedNode = workspace.nodes.find((node) => node.id === selectedNodeId) ?? null
  const renderedEdges = useMemo(() => edges.map((edge) => decorateExecutionEdge(edge, nodeRunStatus)), [edges, nodeRunStatus])

  // React Flow owns transient UI state (selection, measurements, handle bounds).
  // Persisted records only reconcile the domain fields that the app owns.
  useEffect(() => setNodes((current) => reconcileNodes(current, workspace.nodes)), [workspace.nodes])
  useEffect(() => setEdges((current) => reconcileEdges(current, workspace.edges)), [workspace.edges])

  useEffect(() => {
    if (saveState !== 'dirty') return
    if (saveTimer.current) window.clearTimeout(saveTimer.current)
    saveTimer.current = window.setTimeout(() => void save(), 300)
    return () => { if (saveTimer.current) window.clearTimeout(saveTimer.current) }
  }, [workspace, saveState, save])

  const onNodesChange = useCallback((changes: NodeChange[]) => {
    const changed = applyNodeChanges(changes, nodes)
    setNodes(changed)
    const changesPersistedState = changes.some((change) => change.type === 'remove' || change.type === 'position'
      || (change.type === 'dimensions' && Boolean(change.setAttributes)))
    if (!changesPersistedState) return
    const recordsById = new Map(workspace.nodes.map((record) => [record.id, record]))
    const records = changed.map((node) => {
      const record = recordsById.get(node.id) ?? node.data.record as CanvasNodeRecord
      const width = node.width ?? node.measured?.width ?? record.size.width
      const height = node.height ?? node.measured?.height ?? record.size.height
      return { ...record, position: node.position, size: { width, height } } as CanvasNodeRecord
    })
    if (!samePersistedNodes(records, workspace.nodes)) patchWorkspace({ nodes: records })
  }, [nodes, patchWorkspace, workspace.nodes])

  const onEdgesChange = useCallback((changes: EdgeChange[]) => {
    const changed = applyEdgeChanges(changes, edges)
    setEdges(changed)
    if (!changes.some((change) => change.type !== 'select')) return
    const recordsById = new Map(workspace.edges.map((record) => [record.id, record]))
    const records = changed.map((edge) => recordsById.get(edge.id) ?? edge.data!.record as CanvasEdgeRecord)
    if (!samePersistedEdges(records, workspace.edges)) patchWorkspace({ edges: records })
  }, [edges, patchWorkspace, workspace.edges])

  const onConnect = useCallback((connection: Connection) => {
    if (!connection.source || !connection.target) return
    const sourceKind = portKind(connection.sourceHandle)
    const targetKind = portKind(connection.targetHandle)
    if (!sourceKind || sourceKind !== targetKind) return
    const record: CanvasEdgeRecord = { id: crypto.randomUUID(), source: connection.source, target: connection.target, sourcePort: connection.sourceHandle!, targetPort: connection.targetHandle!, kind: sourceKind, label: sourceKind === 'control' ? 'then' : 'context', order: workspace.edges.length }
    patchWorkspace({ edges: [...workspace.edges, record] })
    finishPortDrag()
  }, [finishPortDrag, patchWorkspace, workspace.edges])

  const isValidConnection = useCallback((connection: Edge | Connection) => {
    return connection.source !== connection.target && portKind(connection.sourceHandle) === portKind(connection.targetHandle)
  }, [])

  const addNode = (kind: NodeKind): void => {
    const id = crypto.randomUUID()
    const index = workspace.nodes.length
    const base = { id, kind, title: titleFor(kind), position: { x: 240 + index * 24, y: 180 + index * 20 }, size: { width: kind === 'approval' || kind === 'join' ? 220 : 360, height: kind === 'approval' || kind === 'join' ? 130 : 280 }, zIndex: index + 1 }
    const config = kind === 'agent' ? { preset: 'powershell' as const, command: 'powershell.exe', promptTemplate: '', permissionProfile: 'workspace-write' as const, retries: 0, mutatesWorkspace: true }
      : kind === 'preview' ? { command: 'pnpm dev', url: '', port: null }
      : kind === 'files' ? { selectedPaths: [] as string[] }
      : kind === 'note' ? { markdown: '# New note\n' }
      : kind === 'approval' ? { reason: 'Review before continuing' }
      : { label: 'Join branches' }
    patchWorkspace({ nodes: [...workspace.nodes, { ...base, config } as CanvasNodeRecord] })
  }

  const onViewportChange = useCallback((viewport: Viewport) => patchWorkspace({ viewport }), [patchWorkspace])
  const runIsActive = activeRun?.status === 'queued' || activeRun?.status === 'running' || activeRun?.status === 'paused'

  const prepareRun = async (): Promise<void> => {
    setCheckingPreflight(true)
    setPreflightError('')
    try {
      await save()
      setPreflight(await window.workshop.workflow.preflight(workspace.id))
    } catch (reason) { setPreflightError(reason instanceof Error ? reason.message : String(reason)) }
    finally { setCheckingPreflight(false) }
  }

  const applyTemplate = (id: WorkflowTemplateId): void => {
    if (!window.confirm('Replace the current canvas with this workflow template? Repository files and existing run worktrees will not be deleted.')) return
    const template = createWorkflowTemplate(id)
    patchWorkspace(template)
    setTemplatesOpen(false)
  }

  const closeInspector = (): void => {
    setSelectedNodeId(null)
    setNodes((current) => current.map((node) => node.selected ? { ...node, selected: false } : node))
  }

  const focusNode = (nodeId: string): void => {
    setSelectedNodeId(nodeId)
    setNodes((current) => current.map((node) => ({ ...node, selected: node.id === nodeId })))
    void flowRef.current?.fitView({ nodes: [{ id: nodeId }], padding: 0.55, duration: 350, maxZoom: 1.15 })
  }

  const connectFromMenu = (targetId: string, kind: EdgeKind): void => {
    if (!connectMenu || connectMenu.sourceId === targetId) return
    const duplicate = workspace.edges.some((edge) => edge.source === connectMenu.sourceId && edge.target === targetId && edge.kind === kind)
    if (!duplicate) {
      const record: CanvasEdgeRecord = {
        id: crypto.randomUUID(), source: connectMenu.sourceId, sourcePort: `${kind}-out`, target: targetId, targetPort: `${kind}-in`,
        kind, label: kind === 'control' ? 'then' : 'context', order: workspace.edges.length
      }
      patchWorkspace({ edges: [...workspace.edges, record] })
    }
    setConnectMenu(null)
  }

  return <main className="workspace-shell">
    <header className="app-header">
      <div className="workspace-identity"><span className="logo-tile"><Workflow size={16} /></span><strong>Workshop</strong><i /><span>{workspace.name}</span></div>
      <div className="header-actions">
        <span className={`save-indicator ${saveState}`}>{saveState === 'saving' ? 'Saving…' : saveState === 'dirty' ? 'Unsaved' : 'Saved'}</span>
        <button className="ghost-button" onClick={() => void chooseWorkspace()}><FolderOpen size={15} /> Open</button>
        <button className="ghost-button" onClick={() => setPublishOpen(!publishOpen)}><GitBranch size={15} /> Publish</button>
        {runIsActive
          ? <button className="run-button cancel-run" disabled={busy} onClick={() => void cancelWorkflow()}><Square size={14} fill="currentColor" /> Cancel run</button>
          : <button className="run-button" disabled={busy || checkingPreflight} onClick={() => void prepareRun()}><Play size={15} fill="currentColor" /> {checkingPreflight ? 'Checking…' : 'Run workflow'}</button>}
      </div>
    </header>

    <aside className="node-palette">
      <span className="palette-label">ADD</span>
      <PaletteButton icon={<TerminalSquare />} label="Agent" onClick={() => addNode('agent')} />
      <PaletteButton icon={<MonitorPlay />} label="Preview" onClick={() => addNode('preview')} />
      <PaletteButton icon={<FolderTree />} label="Files" onClick={() => addNode('files')} />
      <PaletteButton icon={<FileText />} label="Note" onClick={() => addNode('note')} />
      <div className="palette-divider" />
      <PaletteButton icon={<ShieldCheck />} label="Approval" onClick={() => addNode('approval')} />
      <PaletteButton icon={<GitMerge />} label="Join" onClick={() => addNode('join')} />
      <div className="palette-divider" />
      <PaletteButton icon={<LayoutTemplate />} label="Templates" onClick={() => setTemplatesOpen(true)} />
    </aside>

    <div className="canvas-area">
      <ReactFlow
        nodes={nodes} edges={renderedEdges} nodeTypes={nodeTypes}
        onNodesChange={onNodesChange} onEdgesChange={onEdgesChange} onConnect={onConnect}
        onSelectionChange={({ nodes: selected }) => setSelectedNodeId(selected.at(-1)?.id ?? null)}
        onNodeContextMenu={(event, node) => { event.preventDefault(); setConnectMenu({ sourceId: node.id, x: Math.min(event.clientX, window.innerWidth - 310), y: Math.min(event.clientY, window.innerHeight - 360) }) }}
        onPaneClick={() => setConnectMenu(null)}
        onInit={(instance) => { flowRef.current = instance }}
        isValidConnection={isValidConnection}
        connectionMode={ConnectionMode.Loose} connectionRadius={32} connectOnClick
        connectionLineComponent={WorkflowConnectionLine}
        defaultViewport={workspace.viewport} onMoveEnd={(_event, viewport) => onViewportChange(viewport)}
        minZoom={0.15} maxZoom={2.25} fitViewOptions={{ padding: 0.2 }} snapToGrid snapGrid={[16, 16]}
        deleteKeyCode={['Backspace', 'Delete']} selectionKeyCode="Shift" multiSelectionKeyCode="Control" panOnScroll
      >
        <Background variant={BackgroundVariant.Dots} gap={22} size={1.2} color="#39475c" />
        <MiniMap pannable zoomable nodeColor={(node) => colorFor(node.type as NodeKind)} maskColor="rgba(5,8,13,.76)" />
        <Controls position="bottom-right" showInteractive={false} />
        <div className={`edge-mode-switch edge-legend ${pendingPort ? 'connecting' : ''}`}>
          {pendingPort
            ? <><span><i className={pendingPort.kind} /> Select the matching port on another node</span><button onClick={cancelPendingPort}>Cancel</button></>
            : <><span><i className="control" /> Control</span><span><i className="context" /> Context</span><em>Click or drag</em></>}
        </div>
        {activeRun && <div className={`workspace-scope-banner nodrag nopan ${workspaceScope}`}>
          <span>Viewing</span>
          <div><button className={workspaceScope === 'project' ? 'active' : ''} onClick={() => setWorkspaceScope('project')}>Original</button><button className={workspaceScope === 'run' ? 'active' : ''} onClick={() => setWorkspaceScope('run')}>Run {activeRun.id.slice(0, 6)}</button></div>
          <small>Files and Preview follow this scope</small>
        </div>}
      </ReactFlow>
    </div>

    {connectMenu && <ConnectMenu sourceId={connectMenu.sourceId} x={connectMenu.x} y={connectMenu.y} nodes={workspace.nodes} onConnect={connectFromMenu} onClose={() => setConnectMenu(null)} />}
    {selectedNode && <NodeInspector node={selectedNode} onClose={closeInspector} />}
    <RunInspector sidePanelOpen={Boolean(selectedNode)} onFocusNode={focusNode} />
    {preflight && <PreflightPanel report={preflight} busy={busy} onClose={() => setPreflight(null)} onStart={(allowDirty) => { setPreflight(null); void runWorkflow(allowDirty) }} />}
    {templatesOpen && <TemplatePicker onClose={() => setTemplatesOpen(false)} onApply={applyTemplate} />}
    {publishOpen && <PublishPanel onClose={() => setPublishOpen(false)} />}
    {preflightError && <ErrorToast message={preflightError} onClose={() => setPreflightError('')} />}
    {error && <ErrorToast message={error} onClose={clearError} />}
  </main>
}

function WorkflowConnectionLine({ fromX, fromY, toX, toY, fromPosition, toPosition, fromHandle }: ConnectionLineComponentProps): React.JSX.Element {
  const kind: EdgeKind = fromHandle?.id?.startsWith('context-') ? 'context' : 'control'
  const color = kind === 'control' ? '#9c89ff' : '#58dfbd'
  const [path, labelX, labelY] = getSmoothStepPath({ sourceX: fromX, sourceY: fromY, sourcePosition: fromPosition, targetX: toX, targetY: toY, targetPosition: toPosition })
  return <g className={`temporary-connection ${kind}`}><path d={path} fill="none" stroke={color} strokeWidth={3} strokeDasharray="7 5" /><rect x={labelX - 27} y={labelY - 10} width={54} height={20} rx={6} fill="#111720" stroke={color} /><text x={labelX} y={labelY + 3} textAnchor="middle" fill="#dce4ef" fontSize={9}>{kind}</text></g>
}

function ConnectMenu({ sourceId, x, y, nodes, onConnect, onClose }: { sourceId: string; x: number; y: number; nodes: CanvasNodeRecord[]; onConnect: (targetId: string, kind: EdgeKind) => void; onClose: () => void }): React.JSX.Element {
  const source = nodes.find((node) => node.id === sourceId)
  return <aside className="connect-to-menu" style={{ left: x, top: y }}>
    <header><div><span>Connect from</span><strong>{source?.title ?? 'Selected node'}</strong></div><button onClick={onClose}>×</button></header>
    <p>Choose a destination and connection type.</p>
    <div>{nodes.filter((node) => node.id !== sourceId).map((node) => <article key={node.id}><span><strong>{node.title}</strong><small>{node.kind}</small></span><button className="control" title="Add control dependency" onClick={() => onConnect(node.id, 'control')}>Control</button><button className="context" title="Pass structured context" onClick={() => onConnect(node.id, 'context')}>Context</button></article>)}</div>
  </aside>
}

function decorateExecutionEdge(edge: Edge, statuses: Record<string, string>): Edge {
  const record = edge.data?.record as CanvasEdgeRecord | undefined
  if (!record) return edge
  const source = statuses[record.source] ?? 'idle'
  const target = statuses[record.target] ?? 'idle'
  const failed = ['failed', 'blocked', 'interrupted', 'cancelled'].includes(source)
  const completed = ['completed', 'skipped'].includes(source) || record.kind === 'context' && target === 'completed'
  const active = source === 'running' || target === 'running' && (completed || record.kind === 'context')
  const phase = failed ? 'failed' : active ? 'active' : completed ? 'completed' : 'waiting'
  const base = record.kind === 'control' ? '#7d68ff' : '#3ed2ae'
  const color = phase === 'failed' ? '#ff6675' : phase === 'completed' ? '#50d19e' : phase === 'active' ? (record.kind === 'control' ? '#b29fff' : '#72f2d1') : base
  const markerEnd = typeof edge.markerEnd === 'object' && edge.markerEnd ? { ...edge.markerEnd, color } : edge.markerEnd
  return { ...edge, animated: phase === 'active', className: `workflow-execution-edge ${record.kind} ${phase}`, style: { ...edge.style, stroke: color, strokeWidth: phase === 'active' ? 3 : 2, opacity: phase === 'waiting' ? 0.48 : 1 }, ...(markerEnd ? { markerEnd } : {}) }
}

function PaletteButton({ icon, label, onClick }: { icon: React.ReactNode; label: string; onClick: () => void }): React.JSX.Element {
  return <button className="palette-button" onClick={onClick}>{icon}<span>{label}</span></button>
}

function titleFor(kind: NodeKind): string { return ({ agent: 'Agent terminal', preview: 'Live preview', files: 'Project files', note: 'Working note', approval: 'Approval gate', join: 'Join branches' })[kind] }
function colorFor(kind: NodeKind): string { return ({ agent: '#f6a344', preview: '#4ed1b1', files: '#7998ff', note: '#f1d66e', approval: '#ff6e7c', join: '#a88cff' })[kind] }
function portKind(handle: string | null | undefined): EdgeKind | null { return handle?.startsWith('control-') ? 'control' : handle?.startsWith('context-') ? 'context' : null }
function reconcileNodes(current: Node[], records: CanvasNodeRecord[]): Node[] {
  const currentById = new Map(current.map((node) => [node.id, node]))
  let changed = current.length !== records.length
  const next = records.map((record) => {
    const existing = currentById.get(record.id)
    if (!existing) {
      changed = true
      return toFlowNode(record)
    }
    const existingRecord = existing.data.record as CanvasNodeRecord
    const domainMatches = existing.type === record.kind
      && existing.position.x === record.position.x && existing.position.y === record.position.y
      && existing.width === record.size.width && existing.height === record.size.height
      && existing.zIndex === record.zIndex && existingRecord === record
    if (domainMatches) return existing
    changed = true
    return {
      ...existing,
      type: record.kind,
      position: record.position,
      width: record.size.width,
      height: record.size.height,
      data: { record },
      zIndex: record.zIndex
    }
  })
  return changed ? next : current
}
function reconcileEdges(current: Edge[], records: CanvasEdgeRecord[]): Edge[] {
  const currentById = new Map(current.map((edge) => [edge.id, edge]))
  let changed = current.length !== records.length
  const next = records.map((record) => {
    const existing = currentById.get(record.id)
    if (existing && existing.data?.record === record) return existing
    changed = true
    const mapped = toFlowEdge(record)
    return existing?.selected === undefined ? mapped : { ...mapped, selected: existing.selected }
  })
  return changed ? next : current
}
function samePersistedNodes(left: CanvasNodeRecord[], right: CanvasNodeRecord[]): boolean {
  return left.length === right.length && left.every((node, index) => {
    const other = right[index]
    return other?.id === node.id && other.position.x === node.position.x && other.position.y === node.position.y
      && other.size.width === node.size.width && other.size.height === node.size.height
  })
}
function samePersistedEdges(left: CanvasEdgeRecord[], right: CanvasEdgeRecord[]): boolean {
  return left.length === right.length && left.every((edge, index) => {
    const other = right[index]
    return other?.id === edge.id && other.source === edge.source && other.target === edge.target
      && other.sourcePort === edge.sourcePort && other.targetPort === edge.targetPort && other.kind === edge.kind
  })
}
