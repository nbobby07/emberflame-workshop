import { useEffect, useState } from 'react'
import type { Node, NodeProps } from '@xyflow/react'
import { ChevronLeft, File, Folder, FolderOpen, RefreshCw } from 'lucide-react'
import type { CanvasNodeRecord, FileEntry } from '@workshop/shared'
import { NodeFrame } from '../NodeFrame'
import { useAppStore } from '../../store'

type FilesRecord = Extract<CanvasNodeRecord, { kind: 'files' }>
type FilesFlowNode = Node<{ record: FilesRecord }, 'files'>

export function FilesNode({ data, selected }: NodeProps<FilesFlowNode>): React.JSX.Element {
  const { record } = data
  const workspace = useAppStore((state) => state.workspace)!
  const activeRun = useAppStore((state) => state.activeRun)
  const scope = useAppStore((state) => state.workspaceScope)
  const setWorkspaceScope = useAppStore((state) => state.setWorkspaceScope)
  const patchNode = useAppStore((state) => state.patchNode)
  const [path, setPath] = useState('')
  const [entries, setEntries] = useState<FileEntry[]>([])
  const [error, setError] = useState('')
  const [refreshKey, setRefreshKey] = useState(0)
  const runId = scope === 'run' ? activeRun?.id ?? null : null

  useEffect(() => {
    setPath('')
  }, [activeRun?.id, scope])

  useEffect(() => {
    let disposed = false
    const load = (): void => {
      void window.workshop.files.list({ workspaceId: workspace.id, runId }, path)
        .then((next) => { if (!disposed) { setEntries(next); setError('') } })
        .catch((reason) => { if (!disposed) setError(String(reason)) })
    }
    load()
    const live = runId && activeRun && ['queued', 'running', 'paused'].includes(activeRun.status)
    const timer = live ? window.setInterval(load, 2_000) : null
    return () => {
      disposed = true
      if (timer !== null) window.clearInterval(timer)
    }
  }, [workspace.id, runId, path, activeRun?.status, refreshKey])

  const toggle = (relativePath: string): void => {
    const selectedPaths = record.config.selectedPaths.includes(relativePath)
      ? record.config.selectedPaths.filter((item) => item !== relativePath)
      : [...record.config.selectedPaths, relativePath]
    patchNode(record.id, { config: { selectedPaths } } as Partial<CanvasNodeRecord>)
  }

  const toggleScope = (): void => {
    if (!activeRun) return
    setPath('')
    setWorkspaceScope(scope === 'run' ? 'project' : 'run')
  }

  return <NodeFrame title={record.title} kind="files" selected={selected} summary={<div className="generic-semantic-summary"><strong>{record.config.selectedPaths.length} attached path{record.config.selectedPaths.length === 1 ? '' : 's'}</strong><span>{scope === 'run' && activeRun ? `Viewing run ${activeRun.id.slice(0, 8)}` : `Viewing original ${workspace.name}`}</span></div>}>
    <div className="file-breadcrumb">
      <button disabled={!path} onClick={() => setPath(path.split(/[\\/]/).slice(0, -1).join('/'))}><ChevronLeft size={14} /></button>
      <button
        className={`file-scope ${scope}`}
        disabled={!activeRun}
        onClick={toggleScope}
        title={scope === 'run'
          ? 'Showing this workflow run worktree. Click for the original project.'
          : activeRun ? 'Showing the original project. Click for workflow run files.' : 'Start a workflow to create a run worktree.'}
      >{scope === 'run' ? `RUN ${activeRun!.id.slice(0, 6)}` : 'PROJECT'}</button>
      <span>{path || workspace.name}</span>
      <button title="Refresh files" onClick={() => setRefreshKey((value) => value + 1)}><RefreshCw size={12} /></button>
      <em>{record.config.selectedPaths.length} attached</em>
    </div>
    <div className="file-list">
      {error && <span className="inline-error">{error}</span>}
      {entries.map((entry) => <div className={`file-row ${record.config.selectedPaths.includes(entry.relativePath) ? 'attached' : ''}`} key={entry.path}>
        <button className="file-open" onDoubleClick={() => entry.kind === 'directory' ? setPath(entry.relativePath) : void window.workshop.files.reveal({ workspaceId: workspace.id, runId }, entry.relativePath)}>
          {entry.kind === 'directory' ? <Folder size={15} /> : <File size={15} />}<span>{entry.name}</span>
        </button>
        {entry.kind === 'file' && <button className="attach-button" onClick={() => toggle(entry.relativePath)}>{record.config.selectedPaths.includes(entry.relativePath) ? '×' : '+'}</button>}
        {entry.kind === 'directory' && <button className="attach-button" onClick={() => setPath(entry.relativePath)}><FolderOpen size={13} /></button>}
      </div>)}
    </div>
  </NodeFrame>
}
