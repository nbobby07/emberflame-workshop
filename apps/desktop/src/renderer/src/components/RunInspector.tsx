import { useEffect, useMemo, useState } from 'react'
import { CheckCircle2, ChevronDown, ChevronUp, Circle, Clock3, FileTerminal, RotateCcw, ShieldCheck, TriangleAlert } from 'lucide-react'
import type { CanvasEdgeRecord, CanvasNodeRecord } from '@workshop/shared'
import { useAppStore } from '../store'

export function RunInspector({ sidePanelOpen = false, onFocusNode }: { sidePanelOpen?: boolean; onFocusNode?: (nodeId: string) => void }): React.JSX.Element | null {
  const workspace = useAppStore((state) => state.workspace)!
  const run = useAppStore((state) => state.activeRun)
  const stepRuns = useAppStore((state) => state.stepRuns)
  const statuses = useAppStore((state) => state.nodeRunStatus)
  const approvals = useAppStore((state) => state.approvals)
  const events = useAppStore((state) => state.workflowEvents)
  const retryNode = useAppStore((state) => state.retryNode)
  const resolveApproval = useAppStore((state) => state.resolveApproval)
  const busy = useAppStore((state) => state.busy)
  const [expanded, setExpanded] = useState(true)
  const [now, setNow] = useState(Date.now())
  const active = run?.status === 'queued' || run?.status === 'running' || run?.status === 'paused'

  useEffect(() => {
    if (!active) return
    const timer = window.setInterval(() => setNow(Date.now()), 1_000)
    return () => window.clearInterval(timer)
  }, [active])

  const latestSteps = useMemo(() => {
    const map = new Map<string, (typeof stepRuns)[number]>()
    for (const step of stepRuns) {
      const current = map.get(step.nodeId)
      if (!current || Date.parse(step.updatedAt) >= Date.parse(current.updatedAt)) map.set(step.nodeId, step)
    }
    return map
  }, [stepRuns])
  if (!run && !approvals.length) return null

  const agents = workspace.nodes.filter((node) => node.kind === 'agent')
  const resumable = [...stepRuns].reverse().find((step) => ['failed', 'interrupted', 'blocked'].includes(step.status))
  const resumableNode = resumable ? workspace.nodes.find((node) => node.id === resumable.nodeId) : null
  const canResume = Boolean(resumable && run && ['failed', 'interrupted', 'blocked'].includes(run.status))
  const latestEvent = events.at(-1)
  const elapsed = run ? formatDuration((run.finishedAt ? Date.parse(run.finishedAt) : now) - Date.parse(run.startedAt)) : '—'

  return <aside className={`run-inspector ${expanded ? 'expanded' : 'collapsed'} ${sidePanelOpen ? 'beside-node-inspector' : ''}`}>
    <header>
      <div><span className="eyebrow">WORKFLOW RUN</span><strong>{run ? `${run.id.slice(0, 8)} · ${run.status}` : 'Approval required'}</strong></div>
      <button title={expanded ? 'Collapse inspector' : 'Expand inspector'} onClick={() => setExpanded(!expanded)}>{expanded ? <ChevronDown size={16} /> : <ChevronUp size={16} />}</button>
    </header>
    {expanded && <>
      {run && <div className="run-metadata">
        <span><Clock3 size={13} /> {elapsed}</span><span title={run.branch}>{run.branch}</span>
        <button onClick={() => void window.workshop.workflow.openRunTerminal(run.id)}><FileTerminal size={14} /> Open worktree terminal</button>
      </div>}
      <div className="run-timeline">
        {agents.map((node) => {
          const step = latestSteps.get(node.id)
          const status = statuses[node.id] ?? step?.status ?? 'queued'
          const Icon = status === 'completed' ? CheckCircle2 : status === 'failed' || status === 'blocked' || status === 'interrupted' ? TriangleAlert : Circle
          const metrics = step?.result ? [
            `${Math.max(1, step.attempt + 1)} attempt${step.attempt ? 's' : ''}`,
            formatDuration(Date.parse(step.result.finishedAt) - Date.parse(step.result.startedAt)),
            `≈${Math.max(1, Math.ceil(step.result.finalText.length / 4)).toLocaleString()} output tokens`,
            step.result.changedFiles.length ? `${step.result.changedFiles.length} changed` : ''
          ].filter(Boolean).join(' · ') : status === 'queued' ? waitingReason(node.id, workspace.nodes, workspace.edges, statuses) : 'No result envelope yet'
          return <button className={`run-step ${status}`} key={node.id} onClick={() => onFocusNode?.(node.id)} title="Focus this agent on the canvas">
            <Icon size={15} /><div><strong>{node.title}</strong><span>{status.replace('-', ' ')}</span><small>{metrics}</small></div>
          </button>
        })}
      </div>
      <div className="run-side-rail">
        {latestEvent && <div className="run-latest"><strong>{latestEvent.type.replaceAll('.', ' ')}</strong><span>#{latestEvent.sequence}</span>{eventDetail(latestEvent.payload) && <p>{eventDetail(latestEvent.payload)}</p>}</div>}
        {canResume && resumable && <div className="recovery-card"><strong>Resume {resumableNode?.title ?? 'failed step'}</strong><span>Completed upstream work and the existing worktree will be reused.</span><button disabled={busy} onClick={() => void retryNode(resumable.nodeId)}><RotateCcw size={13} /> Resume this agent</button></div>}
        {approvals.map((approval) => <div className="approval-card" key={approval.id}><ShieldCheck size={19} /><strong>Approval required</strong><p>{approval.reason}</p><div><button onClick={() => void resolveApproval(approval.id, false)}>Reject</button><button className="approve" onClick={() => void resolveApproval(approval.id, true)}>Approve</button></div></div>)}
      </div>
    </>}
  </aside>
}

function waitingReason(nodeId: string, nodes: CanvasNodeRecord[], edges: CanvasEdgeRecord[], statuses: Record<string, string>): string {
  const waiting = edges.filter((edge) => edge.kind === 'control' && edge.target === nodeId && !['completed', 'skipped'].includes(statuses[edge.source] ?? 'idle'))
    .map((edge) => nodes.find((node) => node.id === edge.source)?.title).filter(Boolean)
  return waiting.length ? `Waiting for ${waiting.slice(0, 2).join(', ')}${waiting.length > 2 ? ` +${waiting.length - 2}` : ''}` : 'Ready for scheduler'
}

function formatDuration(milliseconds: number): string {
  const seconds = Math.max(0, Math.floor(milliseconds / 1_000))
  const minutes = Math.floor(seconds / 60)
  return minutes ? `${minutes}m ${seconds % 60}s` : `${seconds}s`
}

function eventDetail(payload: unknown): string | null {
  if (!payload || typeof payload !== 'object') return null
  const value = payload as { message?: unknown; finalText?: unknown }
  const detail = typeof value.message === 'string' ? value.message : typeof value.finalText === 'string' ? value.finalText : null
  return detail?.trim().slice(-500) || null
}
