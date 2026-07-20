import { describe, expect, it } from 'vitest'
import type { CanvasEdgeRecord, CanvasNodeRecord } from './index'
import { validateWorkflowGraph } from './index'

const node = (id: string): CanvasNodeRecord => ({
  id,
  kind: 'join',
  title: id,
  position: { x: 0, y: 0 },
  size: { width: 200, height: 120 },
  zIndex: 0,
  config: { label: id }
})

const edge = (id: string, source: string, target: string): CanvasEdgeRecord => ({ id, source, target, sourcePort: 'control-out', targetPort: 'control-in', kind: 'control', label: '', order: 0 })

describe('validateWorkflowGraph', () => {
  it('sorts a valid DAG', () => {
    const result = validateWorkflowGraph([node('00000000-0000-4000-8000-000000000001'), node('00000000-0000-4000-8000-000000000002')], [edge('00000000-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002')])
    expect(result.valid).toBe(true)
    expect(result.order).toHaveLength(2)
  })

  it('rejects cycles', () => {
    const a = '00000000-0000-4000-8000-000000000001'
    const b = '00000000-0000-4000-8000-000000000002'
    const result = validateWorkflowGraph([node(a), node(b)], [edge('00000000-0000-4000-8000-000000000003', a, b), edge('00000000-0000-4000-8000-000000000004', b, a)])
    expect(result.valid).toBe(false)
    expect(result.errors).toContain('Control edges must form an acyclic graph')
  })

  it('rejects edges connected to the wrong typed ports', () => {
    const a = '00000000-0000-4000-8000-000000000001'
    const b = '00000000-0000-4000-8000-000000000002'
    const invalid = { ...edge('00000000-0000-4000-8000-000000000003', a, b), sourcePort: 'context-out' }
    expect(validateWorkflowGraph([node(a), node(b)], [invalid]).errors).toContain(`Edge ${invalid.id} uses incompatible control ports`)
  })
})
