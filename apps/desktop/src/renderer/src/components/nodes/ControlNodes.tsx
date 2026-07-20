import type { Node, NodeProps } from '@xyflow/react'
import { GitMerge, ShieldCheck } from 'lucide-react'
import type { CanvasNodeRecord } from '@workshop/shared'
import { NodeFrame } from '../NodeFrame'
import { useAppStore } from '../../store'

type ApprovalRecord = Extract<CanvasNodeRecord, { kind: 'approval' }>
type JoinRecord = Extract<CanvasNodeRecord, { kind: 'join' }>

export function ApprovalNode({ data, selected }: NodeProps<Node<{ record: ApprovalRecord }, 'approval'>>): React.JSX.Element {
  const status = useAppStore((state) => state.nodeRunStatus[data.record.id] ?? 'idle')
  return <NodeFrame title={data.record.title} kind="approval" selected={selected} status={status} compact summary={<div className="generic-semantic-summary"><strong>{status === 'awaiting-approval' ? 'Decision required' : status.replace('-', ' ')}</strong><span>{data.record.config.reason}</span></div>}><div className="control-node-body"><ShieldCheck size={24} /><span>{data.record.config.reason}</span></div></NodeFrame>
}

export function JoinNode({ data, selected }: NodeProps<Node<{ record: JoinRecord }, 'join'>>): React.JSX.Element {
  const workspace = useAppStore((state) => state.workspace)!
  const statuses = useAppStore((state) => state.nodeRunStatus)
  const incoming = workspace.edges.filter((edge) => edge.kind === 'control' && edge.target === data.record.id)
  const completed = incoming.filter((edge) => ['completed', 'skipped'].includes(statuses[edge.source] ?? 'idle')).length
  const status = statuses[data.record.id] ?? (incoming.length && completed === incoming.length ? 'completed' : 'idle')
  return <NodeFrame title={data.record.title} kind="join" selected={selected} status={status} compact summary={<div className="join-semantic-summary"><GitMerge size={16} /><strong>{completed}/{incoming.length} branches complete</strong><span>{data.record.config.label}</span></div>}><div className="control-node-body"><GitMerge size={24} /><span>{data.record.config.label}</span></div></NodeFrame>
}
