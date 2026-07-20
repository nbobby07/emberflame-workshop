import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { SCHEMA_VERSION } from '@workshop/shared'
import { WorkshopStore } from './store'

const roots: string[] = []
afterEach(() => { for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true }) })

describe('WorkshopStore recovery', () => {
  it('marks in-flight runs and steps interrupted after restart', () => {
    const root = mkdtempSync(join(tmpdir(), 'workshop-store-'))
    roots.push(root)
    const workspaceId = '00000000-0000-4000-8000-000000000001'
    const runId = '00000000-0000-4000-8000-000000000002'
    const nodeId = '00000000-0000-4000-8000-000000000003'
    const stepId = '00000000-0000-4000-8000-000000000004'
    const now = new Date().toISOString()
    const store = new WorkshopStore(root)
    store.saveWorkspace({ id: workspaceId, name: 'Fixture', projectRoot: root, viewport: { x: 0, y: 0, zoom: 1 }, nodes: [], edges: [], schemaVersion: SCHEMA_VERSION, updatedAt: now })
    store.saveRun({ id: runId, workspaceId, baseCommit: 'abc', branch: 'workshop/test', worktreePath: root, status: 'running', sequence: 0, startedAt: now, finishedAt: null })
    store.saveStepRun({ id: stepId, runId, nodeId, attempt: 0, status: 'running', result: null, createdAt: now, updatedAt: now })
    store.close()

    const recovered = new WorkshopStore(root)
    expect(recovered.loadRun(runId).status).toBe('interrupted')
    expect(recovered.listStepRuns(runId)[0]?.status).toBe('interrupted')
    recovered.close()
  })
})
