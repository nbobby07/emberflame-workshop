import { create } from 'zustand'
import type { ApprovalRequest, CanvasEdgeRecord, CanvasNodeRecord, EdgeKind, PreviewState, StepRunRecord, TerminalPreset, WorkflowEvent, WorkflowRunRecord, WorkspaceRecord, WorkspaceSummary } from '@workshop/shared'
import { consumeRunStream, flushRunStream, runFeedFromTranscript, type RunFeedEntry } from './run-feed'

export type AgentRunStatus = 'idle' | 'queued' | 'running' | 'awaiting-approval' | 'completed' | 'failed' | 'cancelled' | 'interrupted' | 'blocked' | 'skipped'
export type PendingPort = { nodeId: string; handleId: string; direction: 'source' | 'target'; kind: EdgeKind }
export type WorkspaceScope = 'project' | 'run'

let ignorePortClicksUntil = 0

type AppState = {
  workspace: WorkspaceRecord | null
  recents: WorkspaceSummary[]
  presets: TerminalPreset[]
  previews: Record<string, PreviewState>
  workflowEvents: WorkflowEvent[]
  activeRun: WorkflowRunRecord | null
  approvals: ApprovalRequest[]
  stepRuns: StepRunRecord[]
  runFeed: Record<string, RunFeedEntry[]>
  runOutputBuffers: Record<string, string>
  nodeRunStatus: Record<string, AgentRunStatus>
  invalidNodeIds: string[]
  pendingPort: PendingPort | null
  workspaceScope: WorkspaceScope
  busy: boolean
  error: string | null
  saveState: 'saved' | 'saving' | 'dirty'
  initialize(): Promise<void>
  chooseWorkspace(): Promise<void>
  openWorkspace(id: string): Promise<void>
  patchWorkspace(patch: Partial<Pick<WorkspaceRecord, 'nodes' | 'edges' | 'viewport' | 'name'>>): void
  patchNode(id: string, patch: Partial<CanvasNodeRecord>): void
  connectPort(port: PendingPort): void
  finishPortDrag(): void
  cancelPendingPort(): void
  setWorkspaceScope(scope: WorkspaceScope): void
  save(): Promise<void>
  runWorkflow(allowDirty?: boolean): Promise<void>
  cancelWorkflow(): Promise<void>
  resolveApproval(id: string, approved: boolean): Promise<void>
  retryNode(nodeId: string): Promise<void>
  clearError(): void
}

let subscriptionsReady = false

export const useAppStore = create<AppState>((set, get) => ({
  workspace: null,
  recents: [],
  presets: [],
  previews: {},
  workflowEvents: [],
  activeRun: null,
  approvals: [],
  stepRuns: [],
  runFeed: {},
  runOutputBuffers: {},
  nodeRunStatus: {},
  invalidNodeIds: [],
  pendingPort: null,
  workspaceScope: 'project',
  busy: false,
  error: null,
  saveState: 'saved',

  async initialize() {
    const [recents, presets] = await Promise.all([window.workshop.workspace.list(), window.workshop.terminal.detectPresets()])
    set({ recents, presets })
    if (!subscriptionsReady) {
      subscriptionsReady = true
      window.workshop.preview.onState((preview) => set((state) => ({ previews: { ...state.previews, [preview.nodeId]: preview } })))
      window.workshop.workflow.onEvent((event) => {
        set((state) => {
          const nextStatus = event.type === 'run.completed' ? 'completed' : event.type === 'run.failed' ? 'failed' : event.type === 'run.cancelled' ? 'cancelled' : event.type === 'run.started' || event.type === 'run.resumed' ? 'running' : null
          const runFeed = { ...(state.runFeed ?? {}) }
          const runOutputBuffers = { ...(state.runOutputBuffers ?? {}) }
          const nodeRunStatus = { ...state.nodeRunStatus }
          if (event.nodeId) {
            if (event.type === 'step.started') {
              nodeRunStatus[event.nodeId] = 'running'
              runFeed[event.nodeId] = []
              runOutputBuffers[event.nodeId] = ''
            }
            if (event.type === 'step.completed' || event.type === 'step.failed' || event.type === 'step.cancelled') {
              nodeRunStatus[event.nodeId] = event.type === 'step.completed' ? 'completed' : event.type === 'step.cancelled' ? 'cancelled' : 'failed'
              runFeed[event.nodeId] = flushRunStream(runFeed[event.nodeId] ?? [], runOutputBuffers[event.nodeId] ?? '')
              runOutputBuffers[event.nodeId] = ''
              const finalText = (event.payload as { finalText?: unknown }).finalText
              if (!(runFeed[event.nodeId] ?? []).length && typeof finalText === 'string') runFeed[event.nodeId] = runFeedFromTranscript(finalText)
              if (event.type === 'step.failed' && !(runFeed[event.nodeId] ?? []).some((entry) => entry.kind === 'error' || entry.status === 'failed')) {
                runFeed[event.nodeId] = [...(runFeed[event.nodeId] ?? []), {
                  id: `failure-${event.sequence}`, kind: 'error', title: 'Step failed',
                  detail: typeof finalText === 'string' ? finalText.trim().slice(-2_000) : 'The agent exited unsuccessfully.', status: 'failed'
                }]
              }
            }
            if (event.type === 'step.skipped') nodeRunStatus[event.nodeId] = 'skipped'
            if (event.type === 'approval.requested') nodeRunStatus[event.nodeId] = 'awaiting-approval'
            if (event.type === 'approval.approved') nodeRunStatus[event.nodeId] = 'running'
            if (event.type === 'approval.rejected') nodeRunStatus[event.nodeId] = 'failed'
            if (event.type === 'step.output') {
              const payload = event.payload as { data?: unknown; stream?: unknown }
              if (typeof payload.data === 'string') {
                const parsed = consumeRunStream(
                  runFeed[event.nodeId] ?? [], runOutputBuffers[event.nodeId] ?? '', payload.data,
                  payload.stream === 'stderr' ? 'stderr' : 'stdout'
                )
                runFeed[event.nodeId] = parsed.entries
                runOutputBuffers[event.nodeId] = parsed.pending
              }
            }
          }
          return {
            workflowEvents: [...state.workflowEvents.slice(-499), event], runFeed, runOutputBuffers, nodeRunStatus,
            ...(state.activeRun && nextStatus ? { activeRun: { ...state.activeRun, status: nextStatus } } : {})
          }
        })
        if (event.type === 'approval.requested') {
          const approval = event.payload as ApprovalRequest
          set((state) => ({ approvals: [...state.approvals.filter((item) => item.id !== approval.id), approval] }))
        }
        if (event.type === 'approval.approved' || event.type === 'approval.rejected') {
          const requestId = (event.payload as { requestId: string }).requestId
          set((state) => ({ approvals: state.approvals.filter((item) => item.id !== requestId) }))
        }
        if (event.type === 'step.completed' || event.type === 'step.failed' || event.type === 'step.cancelled') {
          void window.workshop.workflow.listStepRuns(event.runId).then((steps) => {
            if (get().activeRun?.id === event.runId) set({ stepRuns: steps })
          })
        }
      })
    }
  },

  async chooseWorkspace() {
    set({ busy: true, error: null })
    try {
      const root = await window.workshop.workspace.chooseProject()
      if (!root) return
      const workspace = await window.workshop.workspace.create(root)
      const runs = await window.workshop.workflow.listRuns(workspace.id)
      const activeRun = runs[0] ?? null
      const [approvals, stepRuns] = activeRun ? await Promise.all([window.workshop.workflow.listApprovals(activeRun.id), window.workshop.workflow.listStepRuns(activeRun.id)]) : [[], []]
      set({ workspace, workflowEvents: [], activeRun, approvals: approvals.filter((item) => item.status === 'pending'), stepRuns, runFeed: feedsFromSteps(stepRuns), runOutputBuffers: {}, nodeRunStatus: statusesFromSteps(stepRuns), invalidNodeIds: [], pendingPort: null, workspaceScope: activeRun ? 'run' : 'project', saveState: 'saved' })
    } catch (error) { set({ error: errorMessage(error) }) }
    finally { set({ busy: false }) }
  },

  async openWorkspace(id) {
    set({ busy: true, error: null })
    try {
      const workspace = await window.workshop.workspace.load(id)
      const runs = await window.workshop.workflow.listRuns(workspace.id)
      const activeRun = runs[0] ?? null
      const [approvals, stepRuns] = activeRun ? await Promise.all([window.workshop.workflow.listApprovals(activeRun.id), window.workshop.workflow.listStepRuns(activeRun.id)]) : [[], []]
      set({ workspace, workflowEvents: [], activeRun, approvals: approvals.filter((item) => item.status === 'pending'), stepRuns, runFeed: feedsFromSteps(stepRuns), runOutputBuffers: {}, nodeRunStatus: statusesFromSteps(stepRuns), invalidNodeIds: [], pendingPort: null, workspaceScope: activeRun ? 'run' : 'project', saveState: 'saved' })
    } catch (error) { set({ error: errorMessage(error) }) }
    finally { set({ busy: false }) }
  },

  patchWorkspace(patch) {
    set((state) => state.workspace ? ({ workspace: { ...state.workspace, ...patch }, saveState: 'dirty' }) : state)
  },

  patchNode(id, patch) {
    const workspace = get().workspace
    if (!workspace) return
    const nodes = workspace.nodes.map((node) => node.id === id ? ({ ...node, ...patch } as CanvasNodeRecord) : node)
    set((state) => ({ invalidNodeIds: state.invalidNodeIds.filter((nodeId) => nodeId !== id) }))
    get().patchWorkspace({ nodes })
  },

  connectPort(port) {
    if (Date.now() < ignorePortClicksUntil) return
    const workspace = get().workspace
    const pending = get().pendingPort
    if (!workspace) return
    if (!pending) { set({ pendingPort: port, error: null }); return }
    if (pending.nodeId === port.nodeId && pending.handleId === port.handleId) { set({ pendingPort: null }); return }
    if (pending.direction === port.direction) { set({ pendingPort: port, error: 'Choose a port on the opposite side of another node.' }); return }
    if (pending.kind !== port.kind) { set({ pendingPort: port, error: 'Port types must match: purple C to purple C, or green X to green X.' }); return }
    if (pending.nodeId === port.nodeId) { set({ pendingPort: null, error: 'A node cannot connect to itself.' }); return }

    const source = pending.direction === 'source' ? pending : port
    const target = pending.direction === 'target' ? pending : port
    const duplicate = workspace.edges.some((edge) => edge.source === source.nodeId && edge.target === target.nodeId && edge.sourcePort === source.handleId && edge.targetPort === target.handleId)
    if (duplicate) { set({ pendingPort: null, error: 'Those ports are already connected.' }); return }
    const edge: CanvasEdgeRecord = {
      id: crypto.randomUUID(), source: source.nodeId, sourcePort: source.handleId,
      target: target.nodeId, targetPort: target.handleId, kind: source.kind,
      label: source.kind === 'control' ? 'then' : 'context', order: workspace.edges.length
    }
    get().patchWorkspace({ edges: [...workspace.edges, edge] })
    set({ pendingPort: null, error: null })
  },

  finishPortDrag() {
    ignorePortClicksUntil = Date.now() + 250
    set({ pendingPort: null, error: null })
  },

  cancelPendingPort() { set({ pendingPort: null }) },
  setWorkspaceScope(workspaceScope) { set({ workspaceScope }) },

  async save() {
    const workspace = get().workspace
    if (!workspace || get().saveState === 'saving') return
    set({ saveState: 'saving' })
    try {
      const saved = await window.workshop.workspace.save(workspace)
      set({ workspace: saved, saveState: 'saved' })
    } catch (error) { set({ error: errorMessage(error), saveState: 'dirty' }) }
  },

  async runWorkflow(allowDirty = false) {
    const workspace = get().workspace
    if (!workspace) return
    set({ busy: true, error: null, invalidNodeIds: [] })
    try {
      await get().save()
      const validation = await window.workshop.workflow.validate(workspace.nodes, workspace.edges)
      if (!validation.valid) {
        const invalidNodeIds = workspace.nodes.filter((node) => node.kind === 'agent' && validation.errors.some((error) => error.startsWith(node.title))).map((node) => node.id)
        set({ error: `Workflow needs attention:\n${validation.errors.join('\n')}`, invalidNodeIds })
        return
      }
      set({
        workflowEvents: [], approvals: [], stepRuns: [], runFeed: {}, runOutputBuffers: {},
        nodeRunStatus: Object.fromEntries(workspace.nodes.filter((node) => node.kind === 'agent').map((node) => [node.id, 'queued' as const]))
      })
      const startedRun = await window.workshop.workflow.start(workspace.id, allowDirty)
      const currentRun = (await window.workshop.workflow.listRuns(workspace.id)).find((run) => run.id === startedRun.id) ?? startedRun
      set({ activeRun: currentRun, workspaceScope: 'run' })
    } catch (error) { set({ error: errorMessage(error) }) }
    finally { set({ busy: false }) }
  },

  async cancelWorkflow() {
    const run = get().activeRun
    if (!run) return
    set({ busy: true, error: null })
    try {
      await window.workshop.workflow.cancel(run.id)
      set({ activeRun: { ...run, status: 'cancelled', finishedAt: new Date().toISOString() } })
    } catch (error) { set({ error: errorMessage(error) }) }
    finally { set({ busy: false }) }
  },

  async resolveApproval(id, approved) {
    try { await window.workshop.workflow.resolveApproval(id, approved) }
    catch (error) { set({ error: errorMessage(error) }) }
  },
  async retryNode(nodeId) {
    const run = get().activeRun
    if (!run) return
    set((state) => ({ busy: true, error: null, nodeRunStatus: { ...state.nodeRunStatus, [nodeId]: 'queued' } }))
    try {
      await window.workshop.workflow.retry(run.id, nodeId)
      const currentRun = (await window.workshop.workflow.listRuns(run.workspaceId)).find((candidate) => candidate.id === run.id) ?? run
      set({ activeRun: currentRun })
    } catch (error) {
      set((state) => ({ error: errorMessage(error), nodeRunStatus: { ...state.nodeRunStatus, [nodeId]: 'failed' } }))
    }
    finally { set({ busy: false }) }
  },
  clearError() { set({ error: null }) }
}))

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function statusesFromSteps(steps: StepRunRecord[]): Record<string, AgentRunStatus> {
  const statuses: Record<string, AgentRunStatus> = {}
  for (const step of steps) {
    statuses[step.nodeId] = step.status === 'pending' ? 'queued'
      : step.status === 'awaiting-approval' ? 'awaiting-approval'
      : step.status === 'running' || step.status === 'completed' || step.status === 'failed' || step.status === 'cancelled' || step.status === 'interrupted' || step.status === 'blocked' ? step.status
      : 'failed'
  }
  return statuses
}

function feedsFromSteps(steps: StepRunRecord[]): Record<string, RunFeedEntry[]> {
  const feeds: Record<string, RunFeedEntry[]> = {}
  for (const step of steps) {
    if (step.result?.finalText) feeds[step.nodeId] = runFeedFromTranscript(step.result.finalText)
  }
  return feeds
}
