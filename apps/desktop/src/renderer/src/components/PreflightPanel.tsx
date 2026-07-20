import { useState } from 'react'
import { CheckCircle2, CircleAlert, Play, ShieldCheck, X } from 'lucide-react'
import type { WorkflowPreflightReport } from '@workshop/shared'

export function PreflightPanel({ report, busy, onClose, onStart }: {
  report: WorkflowPreflightReport
  busy: boolean
  onClose: () => void
  onStart: (allowDirty: boolean) => void
}): React.JSX.Element {
  const dirty = report.checks.find((check) => check.id === 'git-clean' && check.status === 'warn')
  const [allowDirty, setAllowDirty] = useState(false)
  const canStart = report.ready && (!dirty || allowDirty)

  return <aside className="preflight-panel">
    <header><div><span className="eyebrow">RUN PREFLIGHT</span><strong>{report.ready ? 'Ready with checks' : 'Workflow needs attention'}</strong></div><button onClick={onClose}><X size={17} /></button></header>
    <div className="preflight-summary">
      <span>Up to <strong>{report.estimatedAgentRuns}</strong> agent run{report.estimatedAgentRuns === 1 ? '' : 's'}</span>
      <span><strong>{report.approvalCount}</strong> approval{report.approvalCount === 1 ? '' : 's'}</span>
      <span><strong>{report.packageManager ?? 'No'}</strong> package manager</span>
    </div>
    <div className="preflight-checks">
      {report.checks.map((check) => {
        const Icon = check.status === 'pass' ? CheckCircle2 : CircleAlert
        return <div className={`preflight-check ${check.status}`} key={check.id}><Icon size={16} /><div><strong>{check.label}</strong><span>{check.detail}</span></div></div>
      })}
    </div>
    {dirty && <label className="dirty-consent"><input type="checkbox" checked={allowDirty} onChange={(event) => setAllowDirty(event.target.checked)} /><span><strong>Start from current HEAD anyway</strong><small>Uncommitted project changes stay outside the isolated run.</small></span></label>}
    <p className="preflight-note"><ShieldCheck size={14} /> Provider authentication is never copied or stored by Workshop; the CLI verifies its existing login when each agent starts.</p>
    <footer><button onClick={onClose}>Cancel</button><button className="primary-button" disabled={busy || !canStart} onClick={() => onStart(allowDirty)}><Play size={14} fill="currentColor" /> Start isolated run</button></footer>
  </aside>
}
