import { describe, expect, it } from 'vitest'
import type { CanvasNodeRecord } from '@workshop/shared'
import { toFlowNode } from './canvas-mappers'

describe('persisted canvas node geometry', () => {
  it('seeds persisted dimensions without overriding React Flow measurements', () => {
    const record: Extract<CanvasNodeRecord, { kind: 'agent' }> = {
      id: '00000000-0000-4000-8000-000000000001',
      kind: 'agent',
      title: 'Agent terminal',
      position: { x: 10, y: 20 },
      size: { width: 360, height: 280 },
      zIndex: 1,
      config: {
        preset: 'codex',
        command: 'codex',
        promptTemplate: '',
        permissionProfile: 'workspace-write',
        retries: 0,
        mutatesWorkspace: true
      }
    }

    expect(toFlowNode(record)).toMatchObject({
      id: record.id,
      width: 360,
      height: 280
    })
    expect(toFlowNode(record).measured).toBeUndefined()
  })
})
