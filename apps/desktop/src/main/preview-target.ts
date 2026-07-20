import { WorkshopStore } from './store'

export function resolveWorkspaceCwd(store: WorkshopStore, workspaceId: string, runId?: string | null): string {
  const workspace = store.loadWorkspace(workspaceId)
  if (!runId) return workspace.projectRoot
  const run = store.loadRun(runId)
  if (run.workspaceId !== workspace.id) throw new Error('Run does not belong to this workspace')
  return run.worktreePath
}

export const resolvePreviewCwd = resolveWorkspaceCwd
