import { useCallback, useEffect, useState } from 'react'
import { GitCommit, GitMerge, GitPullRequest, RefreshCw, X } from 'lucide-react'
import { useAppStore } from '../store'

export function PublishPanel({ onClose }: { onClose: () => void }): React.JSX.Element {
  const workspace = useAppStore((state) => state.workspace)!
  const run = useAppStore((state) => state.activeRun)
  const [files, setFiles] = useState<string[]>([])
  const [selectedFiles, setSelectedFiles] = useState<string[]>([])
  const [diff, setDiff] = useState('')
  const [message, setMessage] = useState('Workshop workflow changes')
  const [result, setResult] = useState('')
  const [busy, setBusy] = useState(false)

  const refresh = useCallback(async (): Promise<void> => {
    if (!run) return
    const [nextDiff, changed] = await Promise.all([window.workshop.git.diff(run.id), window.workshop.git.runChangedFiles(run.id)])
    setDiff(nextDiff)
    setFiles(changed)
    setSelectedFiles((current) => current.length ? current.filter((path) => changed.includes(path)) : changed)
  }, [run?.id])

  useEffect(() => { void refresh() }, [workspace.projectRoot, run?.id, refresh])

  const commit = async (): Promise<void> => {
    if (!run) return
    setBusy(true)
    try { await window.workshop.git.commit(run.id, message, selectedFiles); setResult('Selected files committed on the isolated run branch.'); await refresh() }
    catch (error) { setResult(String(error)) } finally { setBusy(false) }
  }
  const apply = async (): Promise<void> => {
    if (!run) return
    setBusy(true)
    try { await window.workshop.git.applyLocally(run.id); setResult(`Merged committed run changes into ${workspace.name}. Uncommitted run files remain preserved in the worktree.`) }
    catch (error) { setResult(String(error)) } finally { setBusy(false) }
  }
  const pr = async (): Promise<void> => {
    if (!run) return
    setBusy(true)
    try { setResult(await window.workshop.git.pushAndCreateDraftPr(run.id, message, `Created from Workshop run ${run.id}.`)) }
    catch (error) { setResult(String(error)) } finally { setBusy(false) }
  }

  return <aside className="publish-panel">
    <header><div><span className="eyebrow">COMPARE, COMMIT & SHIP</span><strong>{run ? run.branch : 'No workflow run yet'}</strong></div><button onClick={onClose}><X size={17} /></button></header>
    {!run ? <div className="publish-empty">Run a workflow to create an isolated branch and review its changes here.</div> : <>
      <div className="publish-scope"><span><small>ORIGINAL</small><strong>{workspace.name}</strong></span><i>← review →</i><span><small>RUN</small><strong>{run.id.slice(0, 8)}</strong></span></div>
      <p className="worktree-preserved">The run worktree stays isolated at <code>{run.worktreePath}</code> until you explicitly commit and apply or publish it.</p>
      <label>Commit message<input value={message} onChange={(event) => setMessage(event.target.value)} /></label>
      <div className="publish-file-header"><strong>{files.length} uncommitted path{files.length === 1 ? '' : 's'}</strong><span><button onClick={() => setSelectedFiles(files)}>Select all</button><button onClick={() => setSelectedFiles([])}>None</button><button title="Refresh comparison" onClick={() => void refresh()}><RefreshCw size={12} /></button></span></div>
      <div className="publish-files">{files.length ? files.map((file) => <label key={file}><input type="checkbox" checked={selectedFiles.includes(file)} onChange={() => setSelectedFiles((current) => current.includes(file) ? current.filter((item) => item !== file) : [...current, file])} /><span>{file}</span></label>) : <p>All current run changes are committed.</p>}</div>
      <div className="diff-view"><pre>{diff || 'No differences from the run base commit.'}</pre></div>
      <div className="publish-actions">
        <button disabled={busy || !selectedFiles.length} onClick={() => void commit()}><GitCommit size={14} /> Commit selected</button>
        <button disabled={busy} onClick={() => void apply()}><GitMerge size={14} /> Apply committed</button>
        <button className="primary-button" disabled={busy} onClick={() => void pr()}><GitPullRequest size={14} /> Draft PR</button>
      </div>
      {result && <p className="publish-result">{result}</p>}
    </>}
  </aside>
}
