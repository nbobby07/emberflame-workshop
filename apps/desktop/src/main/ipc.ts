import { basename, resolve } from 'node:path'
import { randomUUID } from 'node:crypto'
import { dialog, ipcMain, type BrowserWindow, type IpcMainInvokeEvent } from 'electron'
import { canvasEdgeSchema, canvasNodeSchema, SCHEMA_VERSION, workspaceSchema, type PreviewStart, type PreviewTarget, type SaveWorkspaceInput, type WorkspaceRecord, type WorkspaceTarget } from '@workshop/shared'
import { z } from 'zod'
import { WorkshopStore } from './store'
import { TerminalService } from './services/terminal-service'
import { PreviewService } from './services/preview-service'
import { FileService } from './services/file-service'
import { GitService } from './services/git-service'
import { WorkflowService } from './services/workflow-service'
import { assertInside } from './path-security'
import { resolvePreviewCwd, resolveWorkspaceCwd } from './preview-target'

type Services = {
  store: WorkshopStore
  terminal: TerminalService
  preview: PreviewService
  files: FileService
  git: GitService
  workflow: WorkflowService
  getWindow: () => BrowserWindow | null
}

export function registerIpc(services: Services): void {
  const handle = <T extends unknown[], R>(channel: string, handler: (event: IpcMainInvokeEvent, ...args: T) => R | Promise<R>): void => {
    ipcMain.handle(channel, async (event, ...args: T) => {
      assertTrustedSender(event)
      return handler(event, ...args)
    })
  }

  handle('workspace:chooseProject', async () => {
    const result = await dialog.showOpenDialog(services.getWindow()!, { properties: ['openDirectory'], title: 'Choose a Git repository' })
    return result.canceled ? null : resolve(result.filePaths[0]!)
  })
  handle('workspace:create', async (_event, root: string) => {
    const projectRoot = z.string().min(1).parse(root)
    await services.git.status(projectRoot)
    return createWorkspace(services.store, projectRoot)
  })
  handle('workspace:list', () => services.store.listWorkspaces())
  handle('workspace:load', (_event, id: string) => services.store.loadWorkspace(z.string().uuid().parse(id)))
  handle('workspace:save', (_event, input: SaveWorkspaceInput) => {
    const existing = services.store.loadWorkspace(z.string().uuid().parse(input.id))
    const workspace = workspaceSchema.parse({ ...input, projectRoot: existing.projectRoot, updatedAt: new Date().toISOString() })
    return services.store.saveWorkspace(workspace)
  })

  handle('terminal:detectPresets', () => services.terminal.detectPresets())
  handle('terminal:detectModels', (_event, preset: string) => services.terminal.detectModels(z.enum(['powershell', 'codex', 'claude', 'gemini', 'custom']).parse(preset)))
  handle('terminal:start', (_event, input: unknown) => {
    const parsed = z.object({
      nodeId: z.string().uuid(), cwd: z.string().min(1), command: z.string().min(1).max(2000),
      cols: z.number().int().min(2).max(1000), rows: z.number().int().min(1).max(1000),
      preset: z.enum(['powershell', 'codex', 'claude', 'gemini', 'custom']).optional(),
      model: z.string().min(1).max(200).regex(/^[a-zA-Z0-9._:/-]+$/).optional(),
      reasoningEffort: z.enum(['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max', 'ultra']).optional()
    }).parse(input)
    const workspace = findWorkspaceForPath(services.store, parsed.cwd)
    assertInside(workspace.projectRoot, parsed.cwd)
    services.terminal.start({
      nodeId: parsed.nodeId, cwd: parsed.cwd, command: parsed.command, cols: parsed.cols, rows: parsed.rows,
      ...(parsed.preset ? { preset: parsed.preset } : {}),
      ...(parsed.model ? { model: parsed.model } : {}),
      ...(parsed.reasoningEffort ? { reasoningEffort: parsed.reasoningEffort } : {})
    })
  })
  handle('terminal:write', (_event, nodeId: string, data: string) => services.terminal.write(z.string().uuid().parse(nodeId), z.string().max(1_000_000).parse(data)))
  handle('terminal:resize', (_event, nodeId: string, cols: number, rows: number) => services.terminal.resize(z.string().uuid().parse(nodeId), z.number().int().min(2).max(1000).parse(cols), z.number().int().min(1).max(1000).parse(rows)))
  handle('terminal:stop', (_event, nodeId: string) => services.terminal.stop(z.string().uuid().parse(nodeId)))

  handle('preview:detectScripts', (_event, target: PreviewTarget) => {
    const parsed = z.object({ workspaceId: z.string().uuid(), runId: z.string().uuid().nullish() }).parse(target)
    return services.preview.detectScripts(resolvePreviewCwd(services.store, parsed.workspaceId, parsed.runId))
  })
  handle('preview:start', (_event, input: PreviewStart) => {
    const parsed = z.object({
      nodeId: z.string().uuid(), workspaceId: z.string().uuid(), runId: z.string().uuid().nullish(),
      command: z.string().min(1).max(2000), preferredPort: z.number().int().min(1).max(65535).nullish()
    }).parse(input)
    const cwd = resolvePreviewCwd(services.store, parsed.workspaceId, parsed.runId)
    return services.preview.start({ nodeId: parsed.nodeId, cwd, command: parsed.command, ...(parsed.preferredPort !== undefined ? { preferredPort: parsed.preferredPort } : {}) })
  })
  handle('preview:stop', (_event, nodeId: string) => services.preview.stop(z.string().uuid().parse(nodeId)))
  handle('preview:reload', (_event, nodeId: string) => services.preview.reload(z.string().uuid().parse(nodeId)))

  handle('files:list', (_event, target: WorkspaceTarget, relativePath?: string) => {
    const parsed = z.object({ workspaceId: z.string().uuid(), runId: z.string().uuid().nullish() }).parse(target)
    return services.files.list(resolveWorkspaceCwd(services.store, parsed.workspaceId, parsed.runId), relativePath ?? '')
  })
  handle('files:reveal', (_event, target: WorkspaceTarget, relativePath: string) => {
    const parsed = z.object({ workspaceId: z.string().uuid(), runId: z.string().uuid().nullish() }).parse(target)
    return services.files.reveal(resolveWorkspaceCwd(services.store, parsed.workspaceId, parsed.runId), z.string().parse(relativePath))
  })

  handle('workflow:validate', (_event, nodes: unknown[], edges: unknown[]) => services.workflow.validate(z.array(canvasNodeSchema).parse(nodes), z.array(canvasEdgeSchema).parse(edges)))
  handle('workflow:preflight', (_event, workspaceId: string) => services.workflow.preflight(z.string().uuid().parse(workspaceId)))
  handle('workflow:start', (_event, workspaceId: string, allowDirty?: boolean) => services.workflow.start(z.string().uuid().parse(workspaceId), Boolean(allowDirty)))
  handle('workflow:cancel', (_event, runId: string) => services.workflow.cancel(z.string().uuid().parse(runId)))
  handle('workflow:retry', (_event, runId: string, nodeId: string) => services.workflow.retry(z.string().uuid().parse(runId), z.string().uuid().parse(nodeId)))
  handle('workflow:resolveApproval', (_event, requestId: string, approved: boolean) => services.workflow.resolveApproval(z.string().uuid().parse(requestId), z.boolean().parse(approved)))
  handle('workflow:listApprovals', (_event, runId: string) => services.workflow.listApprovals(z.string().uuid().parse(runId)))
  handle('workflow:listRuns', (_event, workspaceId: string) => services.store.listRuns(z.string().uuid().parse(workspaceId)))
  handle('workflow:listStepRuns', (_event, runId: string) => services.store.listStepRuns(z.string().uuid().parse(runId)))
  handle('workflow:openRunTerminal', (_event, runId: string) => services.workflow.openRunTerminal(z.string().uuid().parse(runId)))

  handle('git:status', (_event, root: string) => services.git.status(findWorkspaceForPath(services.store, root).projectRoot))
  handle('git:runChangedFiles', (_event, runId: string) => {
    const run = services.store.loadRun(z.string().uuid().parse(runId))
    return services.git.changedFiles(run.worktreePath)
  })
  handle('git:diff', (_event, runId: string) => services.git.diff(z.string().uuid().parse(runId)))
  handle('git:commit', (_event, runId: string, message: string, files: string[]) => services.git.commit(z.string().uuid().parse(runId), z.string().min(1).max(500).parse(message), z.array(z.string().min(1)).parse(files)))
  handle('git:applyLocally', (_event, runId: string) => services.git.applyLocally(z.string().uuid().parse(runId)))
  handle('git:pushAndCreateDraftPr', (_event, runId: string, title: string, body: string) => services.git.pushAndCreateDraftPr(z.string().uuid().parse(runId), z.string().min(1).max(200).parse(title), z.string().max(20_000).parse(body)))
}

function createWorkspace(store: WorkshopStore, projectRoot: string): WorkspaceRecord {
  const root = resolve(projectRoot)
  const existing = store.findWorkspaceByRoot(root)
  if (existing) return existing
  const now = new Date().toISOString()
  const workspace: WorkspaceRecord = {
    id: randomUUID(), name: basename(root), projectRoot: root, viewport: { x: 80, y: 50, zoom: 0.9 }, schemaVersion: SCHEMA_VERSION, updatedAt: now,
    nodes: [
      { id: randomUUID(), kind: 'files', title: 'Project files', position: { x: 40, y: 80 }, size: { width: 300, height: 420 }, zIndex: 1, config: { selectedPaths: [] } },
      { id: randomUUID(), kind: 'agent', title: 'Agent terminal', position: { x: 390, y: 60 }, size: { width: 560, height: 360 }, zIndex: 2, config: { preset: 'powershell', command: 'powershell.exe', promptTemplate: '', permissionProfile: 'workspace-write', retries: 0, mutatesWorkspace: true } },
      { id: randomUUID(), kind: 'preview', title: 'Live preview', position: { x: 390, y: 470 }, size: { width: 650, height: 440 }, zIndex: 1, config: { command: 'pnpm dev', url: '', port: null } },
      { id: randomUUID(), kind: 'note', title: 'Build brief', position: { x: 1000, y: 80 }, size: { width: 340, height: 310 }, zIndex: 1, config: { markdown: '# Build brief\n\nDescribe the outcome, constraints, and acceptance checks here.' } }
    ],
    edges: []
  }
  return store.saveWorkspace(workspace)
}

function findWorkspaceForPath(store: WorkshopStore, path: string): WorkspaceRecord {
  const resolved = resolve(path)
  const workspace = store.listWorkspaces().map((summary) => store.loadWorkspace(summary.id)).find((candidate) => {
    try { assertInside(candidate.projectRoot, resolved); return true } catch { return false }
  })
  if (!workspace) throw new Error('Path does not belong to an opened workspace')
  return workspace
}

function assertTrustedSender(event: IpcMainInvokeEvent): void {
  const url = event.senderFrame?.url ?? ''
  const trusted = url.startsWith('file://') || /^http:\/\/(localhost|127\.0\.0\.1):\d+\//.test(url)
  if (!trusted) throw new Error('Untrusted IPC sender')
}
