import { useEffect, useMemo, useState } from 'react'
import { Bot, FileCode2, GitMerge, Link2, Settings2, TerminalSquare, X } from 'lucide-react'
import type { AgentModelOption, CanvasNodeRecord } from '@workshop/shared'
import { useAppStore } from '../store'
import type { RunFeedEntry } from '../run-feed'

type AgentRecord = Extract<CanvasNodeRecord, { kind: 'agent' }>
const EMPTY_RUN_FEED: RunFeedEntry[] = []

export function NodeInspector({ node, onClose }: { node: CanvasNodeRecord; onClose: () => void }): React.JSX.Element {
  const patchNode = useAppStore((state) => state.patchNode)
  const presets = useAppStore((state) => state.presets)
  const workspace = useAppStore((state) => state.workspace)!
  const statuses = useAppStore((state) => state.nodeRunStatus)
  const runFeed = useAppStore((state) => state.runFeed[node.id] ?? EMPTY_RUN_FEED)
  const stepRuns = useAppStore((state) => state.stepRuns)
  const [tab, setTab] = useState<'settings' | 'context' | 'output'>('settings')
  const [models, setModels] = useState<AgentModelOption[]>([])

  useEffect(() => { setTab('settings') }, [node.id])
  useEffect(() => {
    if (node.kind !== 'agent') { setModels([]); return }
    let current = true
    void window.workshop.terminal.detectModels(node.config.preset).then((options) => { if (current) setModels(options) }).catch(() => { if (current) setModels([]) })
    return () => { current = false }
  }, [node.id, node.kind === 'agent' ? node.config.preset : ''])

  const latestStep = useMemo(() => [...stepRuns].reverse().find((step) => step.nodeId === node.id), [node.id, stepRuns])
  const incomingContext = workspace.edges.filter((edge) => edge.kind === 'context' && edge.target === node.id)
    .map((edge) => workspace.nodes.find((candidate) => candidate.id === edge.source)).filter((source): source is CanvasNodeRecord => Boolean(source))
  const status = statuses[node.id] ?? latestStep?.status ?? 'idle'

  return <aside className="node-inspector">
    <header>
      <div><span className="eyebrow">SELECTED {node.kind.toUpperCase()}</span><strong>{node.title}</strong><small className={`inspector-status ${status}`}>{status.replace('-', ' ')}</small></div>
      <button title="Close inspector" onClick={onClose}><X size={17} /></button>
    </header>
    <nav>
      <button className={tab === 'settings' ? 'active' : ''} onClick={() => setTab('settings')}><Settings2 size={13} /> Configure</button>
      <button className={tab === 'context' ? 'active' : ''} onClick={() => setTab('context')}><Link2 size={13} /> Context <span>{incomingContext.length}</span></button>
      <button className={tab === 'output' ? 'active' : ''} onClick={() => setTab('output')}><TerminalSquare size={13} /> Output</button>
    </nav>
    <div className="node-inspector-body">
      {tab === 'settings' && <>
        <InspectorField label="Node title"><input value={node.title} onChange={(event) => patchNode(node.id, { title: event.target.value })} /></InspectorField>
        {node.kind === 'agent' && <AgentSettings node={node} models={models} presets={presets} />}
        {node.kind === 'note' && <InspectorField label="Markdown context"><textarea className="inspector-large-input" value={node.config.markdown} onChange={(event) => patchNode(node.id, { config: { markdown: event.target.value } } as Partial<CanvasNodeRecord>)} /></InspectorField>}
        {node.kind === 'preview' && <><InspectorField label="Development command"><input value={node.config.command} onChange={(event) => patchNode(node.id, { config: { ...node.config, command: event.target.value } } as Partial<CanvasNodeRecord>)} /></InspectorField><InfoCard title="Current URL" value={node.config.url || 'Preview is not running'} /></>}
        {node.kind === 'files' && <InfoCard title="Attached project paths" value={node.config.selectedPaths.length ? node.config.selectedPaths.join('\n') : 'No paths attached. Select files from the expanded canvas node.'} />}
        {node.kind === 'approval' && <InspectorField label="Approval reason"><textarea value={node.config.reason} onChange={(event) => patchNode(node.id, { config: { reason: event.target.value } } as Partial<CanvasNodeRecord>)} /></InspectorField>}
        {node.kind === 'join' && <JoinSettings node={node} statuses={statuses} />}
      </>}
      {tab === 'context' && <div className="inspector-context-list">
        {incomingContext.length ? incomingContext.map((source) => <article key={source.id}><span>{source.kind}</span><strong>{source.title}</strong><p>{contextDescription(source, stepRuns)}</p></article>) : <div className="inspector-empty"><Link2 size={22} />No green context edges enter this node.</div>}
      </div>}
      {tab === 'output' && <div className="inspector-output">
        {latestStep?.result && <div className="inspector-result-summary"><span>{latestStep.result.changedFiles.length} changed paths</span><span>Exit {latestStep.result.exitCode ?? '—'}</span><span>{duration(latestStep.result.startedAt, latestStep.result.finishedAt)}</span></div>}
        {runFeed.length ? runFeed.map((entry) => <article className={`${entry.status ?? ''}`} key={entry.id}><header><Bot size={13} /><strong>{entry.title}</strong>{entry.status && <span>{entry.status}</span>}</header>{entry.detail && <p>{entry.detail}</p>}</article>)
          : latestStep?.result?.finalText ? <pre>{latestStep.result.finalText}</pre> : <div className="inspector-empty"><TerminalSquare size={22} />No output has been produced for this node.</div>}
      </div>}
    </div>
  </aside>
}

function AgentSettings({ node, models, presets }: { node: AgentRecord; models: AgentModelOption[]; presets: ReturnType<typeof useAppStore.getState>['presets'] }): React.JSX.Element {
  const patchNode = useAppStore((state) => state.patchNode)
  const update = (patch: Partial<AgentRecord['config']>): void => patchNode(node.id, { config: { ...node.config, ...patch } } as Partial<CanvasNodeRecord>)
  const selectedModel = models.find((model) => model.id === node.config.model)
  return <>
    <div className="inspector-grid-two">
      <InspectorField label="Provider"><select value={node.config.preset} onChange={(event) => {
        const preset = presets.find((candidate) => candidate.id === event.target.value)
        update({ preset: event.target.value as AgentRecord['config']['preset'], ...(preset ? { command: preset.command } : {}), model: undefined, reasoningEffort: undefined })
      }}>{presets.map((preset) => <option key={preset.id} value={preset.id} disabled={!preset.available}>{preset.label}{preset.available ? '' : ' — missing'}</option>)}<option value="custom">Custom</option></select></InspectorField>
      <InspectorField label="Permission"><select value={node.config.permissionProfile} onChange={(event) => update({ permissionProfile: event.target.value as AgentRecord['config']['permissionProfile'] })}><option value="read-only">Read only</option><option value="workspace-write">Workspace write</option><option value="elevated">Elevated</option></select></InspectorField>
    </div>
    <div className="inspector-grid-two">
      <InspectorField label="Model">{node.config.preset === 'codex' ? <select value={node.config.model ?? ''} onChange={(event) => {
        const option = models.find((candidate) => candidate.id === event.target.value)
        update({ model: event.target.value || undefined, reasoningEffort: option?.defaultReasoningEffort || undefined })
      }}><option value="">CLI default</option>{node.config.model && !selectedModel && <option value={node.config.model}>{node.config.model}</option>}{models.map((model) => <option key={model.id} value={model.id}>{model.label}</option>)}</select> : <input value={node.config.model ?? ''} placeholder="CLI default or model ID" onChange={(event) => update({ model: event.target.value || undefined })} />}</InspectorField>
      <InspectorField label="Reasoning"><select value={node.config.reasoningEffort ?? ''} disabled={!selectedModel?.reasoningEfforts.length} onChange={(event) => update({ reasoningEffort: event.target.value || undefined })}><option value="">Model default</option>{selectedModel?.reasoningEfforts.map((effort) => <option key={effort} value={effort}>{effort}</option>)}</select></InspectorField>
    </div>
    {node.config.preset === 'custom' && <InspectorField label="Custom command"><input value={node.config.command} onChange={(event) => update({ command: event.target.value })} /></InspectorField>}
    <div className="inspector-grid-two"><InspectorField label="Retries"><select value={node.config.retries} onChange={(event) => update({ retries: Number(event.target.value) as 0 | 1 | 2 | 3 })}>{[0, 1, 2, 3].map((value) => <option key={value}>{value}</option>)}</select></InspectorField><label className="inspector-check"><input type="checkbox" checked={node.config.mutatesWorkspace} onChange={(event) => update({ mutatesWorkspace: event.target.checked })} /><span><strong>May modify files</strong><small>Serialized with other writing agents</small></span></label></div>
    <InspectorField label="Workflow prompt"><textarea className="inspector-large-input" value={node.config.promptTemplate} onChange={(event) => update({ promptTemplate: event.target.value })} /></InspectorField>
  </>
}

function JoinSettings({ node, statuses }: { node: Extract<CanvasNodeRecord, { kind: 'join' }>; statuses: ReturnType<typeof useAppStore.getState>['nodeRunStatus'] }): React.JSX.Element {
  const workspace = useAppStore((state) => state.workspace)!
  const patchNode = useAppStore((state) => state.patchNode)
  const incoming = workspace.edges.filter((edge) => edge.kind === 'control' && edge.target === node.id)
  const completed = incoming.filter((edge) => ['completed', 'skipped'].includes(statuses[edge.source] ?? 'idle')).length
  return <><InspectorField label="Join label"><input value={node.config.label} onChange={(event) => patchNode(node.id, { config: { label: event.target.value } } as Partial<CanvasNodeRecord>)} /></InspectorField><div className="join-progress"><GitMerge size={18} /><div><strong>{completed}/{incoming.length} branches completed</strong><span>{incoming.length - completed ? 'Waiting for remaining upstream branches' : 'All branches have reached this join'}</span></div><progress value={completed} max={Math.max(1, incoming.length)} /></div></>
}

function InspectorField({ label, children }: { label: string; children: React.ReactNode }): React.JSX.Element { return <label className="inspector-field"><span>{label}</span>{children}</label> }
function InfoCard({ title, value }: { title: string; value: string }): React.JSX.Element { return <div className="inspector-info"><strong><FileCode2 size={13} />{title}</strong><pre>{value}</pre></div> }
function contextDescription(source: CanvasNodeRecord, steps: ReturnType<typeof useAppStore.getState>['stepRuns']): string {
  if (source.kind === 'note') return `${source.config.markdown.length.toLocaleString()} characters of Markdown`
  if (source.kind === 'files') return `${source.config.selectedPaths.length} selected project paths`
  const result = [...steps].reverse().find((step) => step.nodeId === source.id)?.result
  return result ? `${result.changedFiles.length} changed paths · ${result.finalText.length.toLocaleString()} summary characters` : 'Waiting for this source to produce a structured result'
}
function duration(start: string, end: string): string { const seconds = Math.max(0, Math.round((Date.parse(end) - Date.parse(start)) / 1_000)); return seconds > 59 ? `${Math.floor(seconds / 60)}m ${seconds % 60}s` : `${seconds}s` }
