import { afterEach, describe, expect, it } from 'vitest'
import type { WorkspaceRecord } from '@workshop/shared'
import { useAppStore } from './store'

const workspace = (): WorkspaceRecord => ({
  id: '00000000-0000-4000-8000-000000000001', name: 'Fixture', projectRoot: 'C:\\fixture',
  viewport: { x: 0, y: 0, zoom: 1 }, nodes: [], edges: [], schemaVersion: 1, updatedAt: new Date().toISOString()
})

afterEach(() => useAppStore.setState({ workspace: null, pendingPort: null, error: null }))

describe('click-to-connect ports', () => {
  it('connects a folder context output to an agent context input in either click order', () => {
    useAppStore.setState({ workspace: workspace(), pendingPort: null })
    useAppStore.getState().connectPort({ nodeId: '00000000-0000-4000-8000-000000000003', handleId: 'context-in', direction: 'target', kind: 'context' })
    useAppStore.getState().connectPort({ nodeId: '00000000-0000-4000-8000-000000000002', handleId: 'context-out', direction: 'source', kind: 'context' })

    expect(useAppStore.getState().workspace?.edges).toMatchObject([{
      source: '00000000-0000-4000-8000-000000000002', sourcePort: 'context-out',
      target: '00000000-0000-4000-8000-000000000003', targetPort: 'context-in', kind: 'context'
    }])
    expect(useAppStore.getState().pendingPort).toBeNull()
  })

  it('rejects mismatched context and control ports with guidance', () => {
    useAppStore.setState({ workspace: workspace(), pendingPort: null })
    useAppStore.getState().connectPort({ nodeId: '00000000-0000-4000-8000-000000000002', handleId: 'context-out', direction: 'source', kind: 'context' })
    useAppStore.getState().connectPort({ nodeId: '00000000-0000-4000-8000-000000000003', handleId: 'control-in', direction: 'target', kind: 'control' })

    expect(useAppStore.getState().workspace?.edges).toHaveLength(0)
    expect(useAppStore.getState().error).toContain('Port types must match')
  })
})
