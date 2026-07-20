import { useEffect, useState } from 'react'
import type { Node, NodeProps } from '@xyflow/react'
import { ExternalLink, Play, RefreshCw, Square } from 'lucide-react'
import type { CanvasNodeRecord } from '@workshop/shared'
import { NodeFrame } from '../NodeFrame'
import { useAppStore } from '../../store'

type PreviewRecord = Extract<CanvasNodeRecord, { kind: 'preview' }>
type PreviewFlowNode = Node<{ record: PreviewRecord }, 'preview'>

export function PreviewNode({ data, selected }: NodeProps<PreviewFlowNode>): React.JSX.Element {
  const { record } = data
  const workspace = useAppStore((state) => state.workspace)!
  const state = useAppStore((app) => app.previews[record.id])
  const patchNode = useAppStore((app) => app.patchNode)
  const activeRun = useAppStore((app) => app.activeRun)
  const scope = useAppStore((app) => app.workspaceScope)
  const [scripts, setScripts] = useState<Array<{ name: string; command: string }>>([])
  useEffect(() => {
    void window.workshop.preview.detectScripts({ workspaceId: workspace.id, runId: scope === 'run' ? activeRun?.id ?? null : null }).then(setScripts)
  }, [workspace.id, activeRun?.id, scope])
  useEffect(() => {
    if (state?.status === 'running' && state.url !== record.config.url) patchNode(record.id, { config: { ...record.config, url: state.url, port: state.port } } as Partial<CanvasNodeRecord>)
  }, [state?.status, state?.url])

  const start = (): Promise<unknown> => window.workshop.preview.start({ nodeId: record.id, workspaceId: workspace.id, runId: scope === 'run' ? activeRun?.id ?? null : null, command: record.config.command, preferredPort: record.config.port })
  const activeUrl = state?.status === 'running' ? state.url : ''
  return <NodeFrame title={record.title} kind="preview" selected={selected} summary={<div className="generic-semantic-summary"><strong>{state?.status === 'running' ? 'Preview live' : 'Preview stopped'}</strong><span>{activeUrl || record.config.command}</span></div>}>
    <div className="node-toolbar preview-toolbar">
      <input value={record.config.command} onChange={(event) => patchNode(record.id, { config: { ...record.config, command: event.target.value } } as Partial<CanvasNodeRecord>)} list={`scripts-${record.id}`} />
      <datalist id={`scripts-${record.id}`}>{scripts.map((script) => <option key={script.name} value={script.command}>{script.name}</option>)}</datalist>
      {state?.status === 'running' ? <button onClick={() => void window.workshop.preview.stop(record.id)}><Square size={14} /></button> : <button onClick={() => void start()}><Play size={14} /></button>}
      <button onClick={() => void window.workshop.preview.reload(record.id)} disabled={state?.status !== 'running'}><RefreshCw size={14} /></button>
      <span className="preview-scope">{scope === 'run' && activeRun ? `RUN ${activeRun.id.slice(0, 6)}` : 'ORIGINAL'}</span>
      <span className={`status-dot ${state?.status ?? 'stopped'}`} />
    </div>
    {activeUrl ? <webview className="preview-webview" src={activeUrl} partition={`preview:${record.id}`} allowpopups={false} /> : <div className="preview-empty"><ExternalLink size={22} /><strong>No preview running</strong><span>Choose a dev command and press play.</span>{state?.output && <code>{state.output}</code>}</div>}
  </NodeFrame>
}
