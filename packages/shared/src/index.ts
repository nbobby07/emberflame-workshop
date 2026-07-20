import { z } from 'zod'

export const SCHEMA_VERSION = 1 as const

export const nodeKindSchema = z.enum(['agent', 'preview', 'files', 'note', 'approval', 'join'])
export const edgeKindSchema = z.enum(['context', 'control'])
export const permissionProfileSchema = z.enum(['read-only', 'workspace-write', 'elevated'])
export const runStatusSchema = z.enum(['queued', 'running', 'paused', 'blocked', 'completed', 'failed', 'cancelled', 'interrupted'])
export const stepStatusSchema = z.enum(['pending', 'running', 'awaiting-approval', 'blocked', 'completed', 'failed', 'cancelled', 'interrupted'])

export const positionSchema = z.object({ x: z.number(), y: z.number() })
export const sizeSchema = z.object({ width: z.number().min(180), height: z.number().min(120) })
export const viewportSchema = z.object({ x: z.number(), y: z.number(), zoom: z.number().min(0.1).max(3) })

const agentConfigSchema = z.object({
  preset: z.enum(['powershell', 'codex', 'claude', 'gemini', 'custom']).default('powershell'),
  command: z.string().default('powershell.exe'),
  model: z.string().max(200).optional(),
  reasoningEffort: z.string().max(50).optional(),
  promptTemplate: z.string().default(''),
  permissionProfile: permissionProfileSchema.default('workspace-write'),
  retries: z.number().int().min(0).max(3).default(0),
  mutatesWorkspace: z.boolean().default(true)
})

const previewConfigSchema = z.object({
  command: z.string().default('pnpm dev'),
  url: z.string().default(''),
  port: z.number().int().min(1).max(65535).nullable().default(null)
})

const filesConfigSchema = z.object({ selectedPaths: z.array(z.string()).default([]) })
const noteConfigSchema = z.object({ markdown: z.string().default('# Working note\n') })
const approvalConfigSchema = z.object({ reason: z.string().default('Review before continuing') })
const joinConfigSchema = z.object({ label: z.string().default('Join') })

export const canvasNodeSchema = z.discriminatedUnion('kind', [
  z.object({ id: z.string().uuid(), kind: z.literal('agent'), title: z.string(), position: positionSchema, size: sizeSchema, zIndex: z.number().int(), config: agentConfigSchema }),
  z.object({ id: z.string().uuid(), kind: z.literal('preview'), title: z.string(), position: positionSchema, size: sizeSchema, zIndex: z.number().int(), config: previewConfigSchema }),
  z.object({ id: z.string().uuid(), kind: z.literal('files'), title: z.string(), position: positionSchema, size: sizeSchema, zIndex: z.number().int(), config: filesConfigSchema }),
  z.object({ id: z.string().uuid(), kind: z.literal('note'), title: z.string(), position: positionSchema, size: sizeSchema, zIndex: z.number().int(), config: noteConfigSchema }),
  z.object({ id: z.string().uuid(), kind: z.literal('approval'), title: z.string(), position: positionSchema, size: sizeSchema, zIndex: z.number().int(), config: approvalConfigSchema }),
  z.object({ id: z.string().uuid(), kind: z.literal('join'), title: z.string(), position: positionSchema, size: sizeSchema, zIndex: z.number().int(), config: joinConfigSchema })
])

export const canvasEdgeSchema = z.object({
  id: z.string().uuid(),
  source: z.string().uuid(),
  sourcePort: z.string().default('out'),
  target: z.string().uuid(),
  targetPort: z.string().default('in'),
  kind: edgeKindSchema,
  label: z.string().default(''),
  order: z.number().int().default(0)
})

export const workspaceSchema = z.object({
  id: z.string().uuid(),
  name: z.string().min(1),
  projectRoot: z.string().min(1),
  viewport: viewportSchema,
  nodes: z.array(canvasNodeSchema),
  edges: z.array(canvasEdgeSchema),
  schemaVersion: z.literal(SCHEMA_VERSION),
  updatedAt: z.string().datetime()
})

export const stepResultSchema = z.object({
  status: stepStatusSchema,
  exitCode: z.number().int().nullable(),
  finalText: z.string(),
  changedFiles: z.array(z.string()),
  diffSummary: z.string(),
  artifacts: z.array(z.string()),
  previewUrls: z.array(z.string()),
  logPath: z.string(),
  startedAt: z.string().datetime(),
  finishedAt: z.string().datetime()
})

export const workflowRunSchema = z.object({
  id: z.string().uuid(),
  workspaceId: z.string().uuid(),
  baseCommit: z.string(),
  branch: z.string(),
  worktreePath: z.string(),
  status: runStatusSchema,
  sequence: z.number().int().nonnegative(),
  startedAt: z.string().datetime(),
  finishedAt: z.string().datetime().nullable()
})

export const stepRunSchema = z.object({
  id: z.string().uuid(),
  runId: z.string().uuid(),
  nodeId: z.string().uuid(),
  attempt: z.number().int().nonnegative(),
  status: stepStatusSchema,
  result: stepResultSchema.nullable(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime()
})

export const approvalRequestSchema = z.object({
  id: z.string().uuid(),
  runId: z.string().uuid(),
  nodeId: z.string().uuid(),
  reason: z.string(),
  scope: z.string(),
  status: z.enum(['pending', 'approved', 'rejected']),
  createdAt: z.string().datetime(),
  resolvedAt: z.string().datetime().nullable()
})

export const fileEntrySchema = z.object({
  name: z.string(),
  path: z.string(),
  relativePath: z.string(),
  kind: z.enum(['file', 'directory'])
})

export const workspaceSummarySchema = workspaceSchema.pick({ id: true, name: true, projectRoot: true, updatedAt: true })

export type NodeKind = z.infer<typeof nodeKindSchema>
export type EdgeKind = z.infer<typeof edgeKindSchema>
export type PermissionProfile = z.infer<typeof permissionProfileSchema>
export type CanvasNodeRecord = z.infer<typeof canvasNodeSchema>
export type CanvasEdgeRecord = z.infer<typeof canvasEdgeSchema>
export type WorkspaceRecord = z.infer<typeof workspaceSchema>
export type WorkspaceSummary = z.infer<typeof workspaceSummarySchema>
export type StepResult = z.infer<typeof stepResultSchema>
export type WorkflowRunRecord = z.infer<typeof workflowRunSchema>
export type StepRunRecord = z.infer<typeof stepRunSchema>
export type ApprovalRequest = z.infer<typeof approvalRequestSchema>
export type FileEntry = z.infer<typeof fileEntrySchema>

export type TerminalPreset = { id: string; label: string; command: string; available: boolean }
export type AgentModelOption = {
  id: string
  label: string
  reasoningEfforts: string[]
  defaultReasoningEffort: string
}
export type TerminalStart = {
  nodeId: string
  cwd: string
  command: string
  cols: number
  rows: number
  preset?: 'powershell' | 'codex' | 'claude' | 'gemini' | 'custom'
  model?: string
  reasoningEffort?: string
}
export type TerminalOutput = { nodeId: string; data: string }
export type PreviewState = { nodeId: string; status: 'stopped' | 'starting' | 'running' | 'failed'; url: string; port: number | null; output?: string }
export type WorkspaceTarget = { workspaceId: string; runId?: string | null }
export type PreviewTarget = WorkspaceTarget
export type PreviewStart = PreviewTarget & { nodeId: string; command: string; preferredPort?: number | null }
export type WorkflowEvent = { runId: string; sequence: number; type: string; nodeId?: string; payload: unknown; createdAt: string }
export type WorkflowPreflightCheck = { id: string; label: string; status: 'pass' | 'warn' | 'fail'; detail: string }
export type WorkflowPreflightReport = {
  ready: boolean
  packageManager: 'pnpm' | 'npm' | 'yarn' | 'bun' | null
  estimatedAgentRuns: number
  approvalCount: number
  checks: WorkflowPreflightCheck[]
}

export type SaveWorkspaceInput = Pick<WorkspaceRecord, 'id' | 'name' | 'projectRoot' | 'viewport' | 'nodes' | 'edges' | 'schemaVersion'>

export interface WorkshopApi {
  workspace: {
    chooseProject(): Promise<string | null>
    create(projectRoot: string): Promise<WorkspaceRecord>
    list(): Promise<WorkspaceSummary[]>
    load(id: string): Promise<WorkspaceRecord>
    save(workspace: SaveWorkspaceInput): Promise<WorkspaceRecord>
  }
  terminal: {
    detectPresets(): Promise<TerminalPreset[]>
    detectModels(preset: string): Promise<AgentModelOption[]>
    start(input: TerminalStart): Promise<void>
    write(nodeId: string, data: string): Promise<void>
    resize(nodeId: string, cols: number, rows: number): Promise<void>
    stop(nodeId: string): Promise<void>
    onOutput(callback: (event: TerminalOutput) => void): () => void
    onExit(callback: (event: { nodeId: string; exitCode: number }) => void): () => void
  }
  preview: {
    detectScripts(target: PreviewTarget): Promise<Array<{ name: string; command: string }>>
    start(input: PreviewStart): Promise<PreviewState>
    stop(nodeId: string): Promise<void>
    reload(nodeId: string): Promise<PreviewState>
    onState(callback: (state: PreviewState) => void): () => void
  }
  files: {
    list(target: WorkspaceTarget, relativePath?: string): Promise<FileEntry[]>
    reveal(target: WorkspaceTarget, relativePath: string): Promise<void>
  }
  workflow: {
    validate(nodes: CanvasNodeRecord[], edges: CanvasEdgeRecord[]): Promise<{ valid: boolean; errors: string[] }>
    preflight(workspaceId: string): Promise<WorkflowPreflightReport>
    start(workspaceId: string, allowDirty?: boolean): Promise<WorkflowRunRecord>
    cancel(runId: string): Promise<void>
    retry(runId: string, nodeId: string): Promise<void>
    resolveApproval(requestId: string, approved: boolean): Promise<void>
    listApprovals(runId: string): Promise<ApprovalRequest[]>
    listRuns(workspaceId: string): Promise<WorkflowRunRecord[]>
    listStepRuns(runId: string): Promise<StepRunRecord[]>
    openRunTerminal(runId: string): Promise<void>
    onEvent(callback: (event: WorkflowEvent) => void): () => void
  }
  git: {
    status(projectRoot: string): Promise<{ clean: boolean; branch: string; files: string[] }>
    runChangedFiles(runId: string): Promise<string[]>
    diff(runId: string): Promise<string>
    commit(runId: string, message: string, files: string[]): Promise<void>
    applyLocally(runId: string): Promise<void>
    pushAndCreateDraftPr(runId: string, title: string, body: string): Promise<string>
  }
}

export function validateWorkflowGraph(nodes: CanvasNodeRecord[], edges: CanvasEdgeRecord[]): { valid: boolean; errors: string[]; order: string[] } {
  const ids = new Set(nodes.map((node) => node.id))
  const errors: string[] = []
  const control = edges.filter((edge) => edge.kind === 'control')
  const indegree = new Map(nodes.map((node) => [node.id, 0]))
  const outgoing = new Map(nodes.map((node) => [node.id, [] as string[]]))

  for (const edge of edges) {
    if (!ids.has(edge.source) || !ids.has(edge.target)) errors.push(`Edge ${edge.id} references a missing node`)
    if (edge.source === edge.target) errors.push(`Node ${edge.source} cannot connect to itself`)
    const sourceKind = edge.sourcePort.startsWith('control-') ? 'control' : edge.sourcePort.startsWith('context-') ? 'context' : null
    const targetKind = edge.targetPort.startsWith('control-') ? 'control' : edge.targetPort.startsWith('context-') ? 'context' : null
    if ((sourceKind && sourceKind !== edge.kind) || (targetKind && targetKind !== edge.kind)) errors.push(`Edge ${edge.id} uses incompatible ${edge.kind} ports`)
  }
  for (const edge of control) {
    if (!ids.has(edge.source) || !ids.has(edge.target)) continue
    outgoing.get(edge.source)?.push(edge.target)
    indegree.set(edge.target, (indegree.get(edge.target) ?? 0) + 1)
  }

  const queue = nodes.filter((node) => (indegree.get(node.id) ?? 0) === 0).map((node) => node.id).sort()
  const order: string[] = []
  while (queue.length) {
    const id = queue.shift()!
    order.push(id)
    for (const next of outgoing.get(id) ?? []) {
      const value = (indegree.get(next) ?? 0) - 1
      indegree.set(next, value)
      if (value === 0) queue.push(next)
    }
    queue.sort()
  }
  if (order.length !== nodes.length) errors.push('Control edges must form an acyclic graph')
  return { valid: errors.length === 0, errors, order }
}
