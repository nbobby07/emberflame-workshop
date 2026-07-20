import { describe, expect, it } from 'vitest'
import type { StepResult, WorkspaceRecord } from '@workshop/shared'
import { buildWorkflowPrompt } from './workflow-prompt'

describe('buildWorkflowPrompt', () => {
  it('passes only bounded structured results over context edges', () => {
    const sourceId = '00000000-0000-4000-8000-000000000001'
    const targetId = '00000000-0000-4000-8000-000000000002'
    const workspace = {
      id: '00000000-0000-4000-8000-000000000003', name: 'fixture', projectRoot: 'C:\\fixture', schemaVersion: 1,
      viewport: { x: 0, y: 0, zoom: 1 }, updatedAt: new Date().toISOString(),
      nodes: [
        { id: sourceId, kind: 'agent', title: 'Foundation', position: { x: 0, y: 0 }, size: { width: 300, height: 200 }, zIndex: 1, config: { preset: 'codex', command: 'codex', promptTemplate: 'build', permissionProfile: 'workspace-write', retries: 0, mutatesWorkspace: true } },
        { id: targetId, kind: 'agent', title: 'UI', position: { x: 400, y: 0 }, size: { width: 300, height: 200 }, zIndex: 2, config: { preset: 'codex', command: 'codex', promptTemplate: 'build UI', permissionProfile: 'workspace-write', retries: 0, mutatesWorkspace: true } }
      ],
      edges: [{ id: '00000000-0000-4000-8000-000000000004', source: sourceId, target: targetId, sourcePort: 'context-out', targetPort: 'context-in', kind: 'context', label: 'context', order: 0 }]
    } as WorkspaceRecord
    const result: StepResult = { status: 'completed', exitCode: 0, finalText: 'summary', changedFiles: ['src/app.ts'], diffSummary: '1 file changed', artifacts: [], previewUrls: [], logPath: 'raw.log', startedAt: new Date().toISOString(), finishedAt: new Date().toISOString() }
    const prompt = buildWorkflowPrompt(workspace, workspace.nodes[1] as Extract<WorkspaceRecord['nodes'][number], { kind: 'agent' }>, new Map([[sourceId, result]]))

    expect(prompt).toContain('UPSTREAM RESULT — Foundation')
    expect(prompt).toContain('summary')
    expect(prompt).not.toContain('raw.log')
    expect(prompt).toContain('matching package manager')
  })
})
