import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { WorkshopStore } from './store'
import { resolvePreviewCwd } from './preview-target'

const roots: string[] = []
afterEach(() => { for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true }) })

describe('resolvePreviewCwd', () => {
  it('allows a workspace root or its own run worktree and rejects a foreign run', () => {
    const root = mkdtempSync(join(tmpdir(), 'workshop-preview-target-'))
    roots.push(root)
    const store = new WorkshopStore(join(root, 'data'))
    const firstWorkspaceId = '00000000-0000-4000-8000-000000000001'
    const secondWorkspaceId = '00000000-0000-4000-8000-000000000002'
    const runId = '00000000-0000-4000-8000-000000000003'
    const now = new Date().toISOString()

    for (const [id, name] of [[firstWorkspaceId, 'one'], [secondWorkspaceId, 'two']] as const) {
      store.saveWorkspace({ id, name, projectRoot: join(root, name), viewport: { x: 0, y: 0, zoom: 1 }, nodes: [], edges: [], schemaVersion: 1, updatedAt: now })
    }
    const worktreePath = join(root, 'worktrees', runId)
    store.saveRun({ id: runId, workspaceId: firstWorkspaceId, baseCommit: 'abc', branch: 'workshop/test', worktreePath, status: 'completed', sequence: 0, startedAt: now, finishedAt: now })

    expect(resolvePreviewCwd(store, firstWorkspaceId)).toBe(join(root, 'one'))
    expect(resolvePreviewCwd(store, firstWorkspaceId, runId)).toBe(worktreePath)
    expect(() => resolvePreviewCwd(store, secondWorkspaceId, runId)).toThrow('does not belong')
    store.close()
  })
})
