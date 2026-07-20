import type { PropsWithChildren } from 'react'
import { Handle, NodeResizer, Position, useNodeId, useStore } from '@xyflow/react'
import type { EdgeKind, NodeKind } from '@workshop/shared'
import { useAppStore, type AgentRunStatus } from '../store'

const accent: Record<NodeKind, string> = {
  agent: '#f6a344', preview: '#4ed1b1', files: '#7998ff', note: '#f1d66e', approval: '#ff6e7c', join: '#a88cff'
}

export function NodeFrame({ title, kind, selected, compact = false, status = 'idle', summary, children }: PropsWithChildren<{ title: string; kind: NodeKind; selected: boolean; compact?: boolean; status?: AgentRunStatus; summary?: React.ReactNode }>): React.JSX.Element {
  const nodeId = useNodeId()
  const zoom = useStore((state) => state.transform[2])
  const semanticLevel = zoom < 0.42 ? 'overview' : zoom < 0.82 ? 'compact' : 'full'
  const pendingPort = useAppStore((state) => state.pendingPort)
  const connectPort = useAppStore((state) => state.connectPort)
  const portClass = (handleId: string, direction: 'source' | 'target', edgeKind: EdgeKind): string => {
    const pending = pendingPort?.nodeId === nodeId && pendingPort.handleId === handleId ? 'pending-port' : ''
    const compatibility = pendingPort && pendingPort.nodeId !== nodeId
      ? pendingPort.direction !== direction && pendingPort.kind === edgeKind ? 'compatible-port' : 'incompatible-port'
      : ''
    return `workflow-handle ${edgeKind}-handle ${pending} ${compatibility}`
  }
  const clickPort = (handleId: string, direction: 'source' | 'target', edgeKind: EdgeKind): void => {
    if (nodeId) connectPort({ nodeId, handleId, direction, kind: edgeKind })
  }

  return <div className={`workshop-node semantic-${semanticLevel} status-${status} ${compact ? 'compact-node' : ''} ${selected ? 'selected-node' : ''}`} style={{ '--accent': accent[kind] } as React.CSSProperties}>
    <NodeResizer minWidth={compact ? 180 : 260} minHeight={compact ? 100 : 180} isVisible={selected && semanticLevel === 'full'} lineClassName="node-resize-line" handleClassName="node-resize-handle" />
    <Handle type="target" position={Position.Left} id="control-in" className={portClass('control-in', 'target', 'control')} style={{ top: '42%' }} title="Control input — click or drag" aria-label="Control input" onClick={(event) => { event.stopPropagation(); clickPort('control-in', 'target', 'control') }} />
    <Handle type="target" position={Position.Left} id="context-in" className={portClass('context-in', 'target', 'context')} style={{ top: '62%' }} title="Context input — click or drag" aria-label="Context input" onClick={(event) => { event.stopPropagation(); clickPort('context-in', 'target', 'context') }} />
    <header className="node-titlebar drag-handle">
      <span className="traffic-dots"><i /><i /><i /></span>
      <strong>{title}</strong>{status !== 'idle' && <span className={`node-status-pill ${status}`}>{status.replace('-', ' ')}</span>}<span className="node-kind">{kind}</span>
    </header>
    <div className="node-content nodrag">
      <div className="semantic-summary">{summary ?? <span className="semantic-default-summary">Select to inspect this {kind} node</span>}</div>
      <div className="semantic-details">{children}</div>
    </div>
    <Handle type="source" position={Position.Right} id="control-out" className={portClass('control-out', 'source', 'control')} style={{ top: '42%' }} title="Control output — click or drag" aria-label="Control output" onClick={(event) => { event.stopPropagation(); clickPort('control-out', 'source', 'control') }} />
    <Handle type="source" position={Position.Right} id="context-out" className={portClass('context-out', 'source', 'context')} style={{ top: '62%' }} title="Context output — click or drag" aria-label="Context output" onClick={(event) => { event.stopPropagation(); clickPort('context-out', 'source', 'context') }} />
  </div>
}
