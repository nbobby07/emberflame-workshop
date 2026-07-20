import { MarkerType, type Edge, type Node } from '@xyflow/react'
import type { CanvasEdgeRecord, CanvasNodeRecord } from '@workshop/shared'

export function toFlowNode(record: CanvasNodeRecord): Node {
  const width = record.size.width
  const height = record.size.height
  // Measurements and handle geometry are transient React Flow state. Supplying
  // them from persistence causes its measurement observer to fight the renderer.
  return {
    id: record.id,
    type: record.kind,
    position: record.position,
    width,
    height,
    data: { record },
    dragHandle: '.drag-handle',
    zIndex: record.zIndex
  }
}

export function toFlowEdge(record: CanvasEdgeRecord): Edge {
  return {
    id: record.id, source: record.source, target: record.target,
    sourceHandle: record.sourcePort === 'out' ? `${record.kind}-out` : record.sourcePort,
    targetHandle: record.targetPort === 'in' ? `${record.kind}-in` : record.targetPort,
    label: record.label, data: { record }, type: 'smoothstep', animated: false,
    style: { stroke: record.kind === 'control' ? '#7d68ff' : '#3ed2ae', strokeWidth: 2 },
    markerEnd: { type: MarkerType.ArrowClosed, color: record.kind === 'control' ? '#7d68ff' : '#3ed2ae' },
    labelStyle: { fill: '#b8c2d2', fontSize: 10 }, labelBgStyle: { fill: '#11151d', fillOpacity: 0.9 }
  }
}
