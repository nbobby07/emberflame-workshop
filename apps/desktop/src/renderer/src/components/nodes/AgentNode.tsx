import { useEffect, useRef, useState } from 'react'
import type { NodeProps, Node } from '@xyflow/react'
import { FitAddon } from '@xterm/addon-fit'
import { Terminal } from '@xterm/xterm'
import { Bot, CheckCircle2, CircleEllipsis, FileCode2, Link2, Play, Square, TerminalSquare, TriangleAlert, Workflow } from 'lucide-react'
import type { AgentModelOption, CanvasNodeRecord } from '@workshop/shared'
import { NodeFrame } from '../NodeFrame'
import { useAppStore } from '../../store'
import type { RunFeedEntry } from '../../run-feed'

type AgentRecord = Extract<CanvasNodeRecord, { kind: 'agent' }>
type AgentFlowNode = Node<{ record: AgentRecord }, 'agent'>
const EMPTY_RUN_FEED: RunFeedEntry[] = []

export function AgentNode({ data, selected }: NodeProps<AgentFlowNode>): React.JSX.Element {
  const { record } = data
  const workspace = useAppStore((state) => state.workspace)!
  const presets = useAppStore((state) => state.presets)
  const patchNode = useAppStore((state) => state.patchNode)
  const activeRun = useAppStore((state) => state.activeRun)
  const stepRuns = useAppStore((state) => state.stepRuns)
  // useSyncExternalStore selectors must return a stable snapshot. A literal []
  // here creates a new value on every read and sends React into an update loop.
  const runFeed = useAppStore((state) => state.runFeed?.[record.id] ?? EMPTY_RUN_FEED)
  const runStatuses = useAppStore((state) => state.nodeRunStatus)
  const runStatus = runStatuses[record.id] ?? 'idle'
  const needsWorkflowConfig = useAppStore((state) => state.invalidNodeIds.includes(record.id))
  const terminalElement = useRef<HTMLDivElement>(null)
  const terminalRef = useRef<Terminal | null>(null)
  const fitRef = useRef<FitAddon | null>(null)
  const feedElement = useRef<HTMLDivElement>(null)
  const runningRef = useRef(false)
  const [running, setRunning] = useState(false)
  const [terminalError, setTerminalError] = useState('')
  const [view, setView] = useState<'terminal' | 'run' | 'context'>('terminal')
  const [models, setModels] = useState<AgentModelOption[]>([])

  useEffect(() => {
    if (!terminalElement.current) return
    const terminal = new Terminal({ fontFamily: 'Cascadia Code, Consolas, monospace', fontSize: 12, cursorBlink: true, theme: { background: '#090c11', foreground: '#cdd7e6', cursor: '#f6a344', selectionBackground: '#3f4b62' } })
    const fit = new FitAddon()
    terminal.loadAddon(fit)
    terminal.open(terminalElement.current)
    fit.fit()
    terminal.writeln('\x1b[38;5;244mReady. Start the session to open this project.\x1b[0m')
    const input = terminal.onData((value) => { if (runningRef.current) void window.workshop.terminal.write(record.id, value) })
    const offOutput = window.workshop.terminal.onOutput((event) => { if (event.nodeId === record.id) terminal.write(event.data) })
    const offExit = window.workshop.terminal.onExit((event) => { if (event.nodeId === record.id) { runningRef.current = false; setRunning(false); terminal.writeln(`\r\n\x1b[38;5;244mSession exited (${event.exitCode}).\x1b[0m`) } })
    terminalRef.current = terminal
    fitRef.current = fit
    let resizeFrame: number | null = null
    let lastCols = terminal.cols
    let lastRows = terminal.rows
    const observer = new ResizeObserver(() => {
      if (resizeFrame !== null) return
      resizeFrame = window.requestAnimationFrame(() => {
        resizeFrame = null
        const nextDimensions = fit.proposeDimensions()
        if (!nextDimensions || (nextDimensions.cols === terminal.cols && nextDimensions.rows === terminal.rows)) return
        fit.fit()
        if (!runningRef.current || (terminal.cols === lastCols && terminal.rows === lastRows)) return
        lastCols = terminal.cols
        lastRows = terminal.rows
        void window.workshop.terminal.resize(record.id, lastCols, lastRows)
      })
    })
    observer.observe(terminalElement.current)
    return () => {
      observer.disconnect()
      if (resizeFrame !== null) window.cancelAnimationFrame(resizeFrame)
      input.dispose()
      offOutput()
      offExit()
      terminal.dispose()
      void window.workshop.terminal.stop(record.id)
    }
  }, [record.id])

  useEffect(() => {
    if (view !== 'terminal') return
    const frame = window.requestAnimationFrame(() => fitRef.current?.fit())
    return () => window.cancelAnimationFrame(frame)
  }, [view])

  useEffect(() => {
    let current = true
    void window.workshop.terminal.detectModels(record.config.preset).then((options) => {
      if (current) setModels(options)
    }).catch(() => {
      if (current) setModels([])
    })
    return () => { current = false }
  }, [record.config.preset])

  useEffect(() => {
    if (needsWorkflowConfig) setView('run')
  }, [needsWorkflowConfig])

  useEffect(() => {
    if (runStatus === 'running') setView('run')
  }, [runStatus])

  useEffect(() => {
    const element = feedElement.current
    if (element) element.scrollTop = element.scrollHeight
  }, [runFeed])

  const start = async (): Promise<void> => {
    const terminal = terminalRef.current
    fitRef.current?.fit()
    if (!terminal) return
    terminal.clear()
    setTerminalError('')
    try {
      await window.workshop.terminal.start({
        nodeId: record.id,
        cwd: workspace.projectRoot,
        command: record.config.command,
        cols: terminal.cols,
        rows: terminal.rows,
        preset: record.config.preset,
        ...(record.config.model ? { model: record.config.model } : {}),
        ...(record.config.reasoningEffort ? { reasoningEffort: record.config.reasoningEffort } : {})
      })
      runningRef.current = true
      setRunning(true)
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      setTerminalError(message)
      terminal.writeln(`\x1b[31m${message}\x1b[0m`)
    }
  }

  const updateConfig = (patch: Partial<AgentRecord['config']>): void => patchNode(record.id, { config: { ...record.config, ...patch } } as Partial<CanvasNodeRecord>)
  const changePreset = (presetId: string): void => {
    const preset = presets.find((item) => item.id === presetId)
    updateConfig({
      preset: presetId as AgentRecord['config']['preset'],
      ...(preset ? { command: preset.command } : {}),
      model: undefined,
      reasoningEffort: undefined
    })
  }
  const selectedModel = models.find((model) => model.id === record.config.model)
  const incomingContext = workspace.edges.filter((edge) => edge.kind === 'context' && edge.target === record.id).map((edge) => workspace.nodes.find((node) => node.id === edge.source)).filter(Boolean) as CanvasNodeRecord[]
  const contextCharacters = record.config.promptTemplate.length + incomingContext.reduce((total, source) => {
    const result = [...stepRuns].reverse().find((step) => step.nodeId === source.id && step.result)?.result
    return total + (source.kind === 'note' ? source.config.markdown.length : source.kind === 'files' ? source.config.selectedPaths.join('\n').length : 0) + (result?.finalText.length ?? 0) + (result?.diffSummary.length ?? 0)
  }, 0)
  const waitingOn = workspace.edges.filter((edge) => edge.kind === 'control' && edge.target === record.id)
    .map((edge) => workspace.nodes.find((node) => node.id === edge.source))
    .filter((node): node is CanvasNodeRecord => Boolean(node) && !['completed', 'skipped'].includes(runStatuses[node!.id] ?? 'idle'))
  const latestFeedEntry = runFeed.at(-1)
  const waitingText = runStatus === 'queued'
    ? waitingOn.length ? `Waiting for ${waitingOn.slice(0, 2).map((node) => node.title).join(', ')}${waitingOn.length > 2 ? ` +${waitingOn.length - 2}` : ''}` : 'Ready for the scheduler'
    : latestFeedEntry?.detail || latestFeedEntry?.title || (runStatus === 'completed' ? 'Step completed' : 'No activity yet')

  return <NodeFrame title={record.title} kind="agent" selected={selected} status={runStatus} summary={<div className="agent-semantic-summary">
    <div><Bot size={15} /><strong>{record.config.model?.replace('gpt-5.6-', '') || record.config.preset}</strong>{record.config.reasoningEffort && <span>{record.config.reasoningEffort}</span>}</div>
    <p>{waitingText}</p>
    <small>{incomingContext.length} context source{incomingContext.length === 1 ? '' : 's'} · {record.config.permissionProfile}</small>
  </div>}>
    <div className="agent-view-tabs">
      <div><button className={view === 'terminal' ? 'active' : ''} onClick={() => setView('terminal')}>Terminal</button><button className={view === 'run' ? 'active' : ''} onClick={() => setView('run')}>Run</button><button className={view === 'context' ? 'active' : ''} onClick={() => setView('context')}>Context</button></div>
      <span className={`run-status ${runStatus}`}>{runStatus.replace('-', ' ')}</span>
    </div>
    <div className={`node-toolbar agent-terminal-control ${view === 'terminal' ? 'active' : ''}`}>
      <select value={record.config.preset} onChange={(event) => changePreset(event.target.value)}>
        {presets.map((preset) => <option key={preset.id} value={preset.id} disabled={!preset.available}>{preset.label}{preset.available ? '' : ' — missing'}</option>)}
        <option value="custom">Custom command</option>
      </select>
      <button className={running ? 'danger-icon' : ''} onClick={() => running ? void window.workshop.terminal.stop(record.id) : void start()} title={running ? 'Stop session' : 'Start session'}>{running ? <Square size={14} /> : <Play size={14} />}</button>
      <span className="mode-chip"><Workflow size={12} /> {record.config.permissionProfile}</span>
      {record.config.model && <span className="model-chip" title={`${record.config.model}${record.config.reasoningEffort ? ` / ${record.config.reasoningEffort}` : ''}`}>{record.config.model.replace('gpt-5.6-', '')}{record.config.reasoningEffort ? ` · ${record.config.reasoningEffort}` : ''}</span>}
    </div>
    {record.config.preset === 'custom' && <input className={`node-input agent-terminal-control ${view === 'terminal' ? 'active' : ''}`} value={record.config.command} onChange={(event) => updateConfig({ command: event.target.value })} placeholder="Command" />}
    <div ref={terminalElement} className={`terminal-surface agent-terminal-control ${view === 'terminal' ? 'active' : ''}`} />
    {terminalError && <div className={`terminal-error agent-terminal-control ${view === 'terminal' ? 'active' : ''}`}>{terminalError}</div>}
    <div className={`run-summary agent-run-control ${view === 'run' ? 'active' : ''}`}>
      <span>{needsWorkflowConfig ? 'Choose an agent and add a prompt' : runStatus === 'running' ? 'Headless agent running — live output below' : activeRun ? `Run ${activeRun.id.slice(0, 8)}` : 'Ready for a workflow'}</span>
      <select className="run-preset-select" value={record.config.preset} onChange={(event) => changePreset(event.target.value)}>
        {presets.map((preset) => <option key={preset.id} value={preset.id} disabled={!preset.available}>{preset.label}{preset.available ? '' : ' — missing'}</option>)}
        <option value="custom">Custom</option>
      </select>
    </div>
    <div className={`agent-model-toolbar agent-run-control ${view === 'run' ? 'active' : ''}`}>
      <label>
        <span>Workflow model</span>
        {record.config.preset === 'codex' ? <select value={record.config.model ?? ''} onChange={(event) => {
          const model = models.find((item) => item.id === event.target.value)
          updateConfig({ model: event.target.value || undefined, reasoningEffort: model?.defaultReasoningEffort || undefined })
        }}>
          <option value="">CLI default</option>
          {record.config.model && !selectedModel && <option value={record.config.model}>{record.config.model}</option>}
          {models.map((model) => <option key={model.id} value={model.id}>{model.label}</option>)}
        </select> : ['claude', 'gemini'].includes(record.config.preset) ? <input value={record.config.model ?? ''} onChange={(event) => updateConfig({ model: event.target.value || undefined })} placeholder="CLI default or model ID" /> : <input value="Not used" disabled />}
      </label>
      <label>
        <span>Reasoning</span>
        <select value={record.config.reasoningEffort ?? ''} disabled={record.config.preset !== 'codex' || !selectedModel?.reasoningEfforts.length} onChange={(event) => updateConfig({ reasoningEffort: event.target.value || undefined })}>
          <option value="">Model default{selectedModel?.defaultReasoningEffort ? ` (${selectedModel.defaultReasoningEffort})` : ''}</option>
          {selectedModel?.reasoningEfforts.map((effort) => <option key={effort} value={effort}>{effort}</option>)}
        </select>
      </label>
    </div>
    <div ref={feedElement} className={`run-feed agent-run-control ${view === 'run' ? 'active' : ''}`}>
      {runFeed.length ? runFeed.map((entry) => <RunFeedItem entry={entry} key={entry.id} />) : <div className="run-feed-empty"><CircleEllipsis size={18} /><span>{runStatus === 'running' ? 'Waiting for the first agent event…' : 'Agent activity will appear here.'}</span></div>}
    </div>
    <div className={`agent-context agent-context-control ${view === 'context' ? 'active' : ''}`}>
      <header><span><Link2 size={13} /> Structured handoff preview</span><strong>≈ {Math.ceil(contextCharacters / 4).toLocaleString()} tokens</strong></header>
      {incomingContext.length ? incomingContext.map((source) => {
        const result = [...stepRuns].reverse().find((step) => step.nodeId === source.id && step.result)?.result
        const detail = source.kind === 'note' ? `${source.config.markdown.length.toLocaleString()} note characters`
          : source.kind === 'files' ? `${source.config.selectedPaths.length} selected paths`
          : result ? `${result.changedFiles.length} changed paths · ${result.finalText.length.toLocaleString()} summary characters`
          : source.kind === 'preview' && source.config.url ? source.config.url : 'Waiting for this source to produce context'
        return <div className="context-source" key={source.id}><span>{source.kind}</span><strong>{source.title}</strong><p>{detail}</p></div>
      }) : <div className="context-empty">No green context edges enter this agent. Purple control edges schedule execution but do not pass prompt content.</div>}
      <p className="context-policy">Raw terminal and JSONL logs are excluded. Summaries, changed files, diff stats, artifacts, and preview URLs are bounded before handoff.</p>
    </div>
    {needsWorkflowConfig && <div className="workflow-config-error">Select Codex, Claude, Gemini, or Custom, then enter the required workflow prompt below.</div>}
    <textarea className="prompt-template" value={record.config.promptTemplate} onChange={(event) => updateConfig({ promptTemplate: event.target.value })} placeholder="Workflow prompt for this agent…" />
  </NodeFrame>
}

function RunFeedItem({ entry }: { entry: RunFeedEntry }): React.JSX.Element {
  const Icon = entry.kind === 'message' ? Bot
    : entry.kind === 'command' ? TerminalSquare
    : entry.kind === 'files' ? FileCode2
    : entry.kind === 'error' || entry.status === 'failed' || entry.status === 'warning' ? TriangleAlert
    : entry.status === 'completed' ? CheckCircle2
    : CircleEllipsis
  const [summary = '', ...outputParts] = (entry.detail ?? '').split(/\n\n/)
  const output = outputParts.join('\n\n')

  return <article className={`run-feed-item ${entry.kind} ${entry.status ?? ''}`}>
    <span className="run-feed-icon"><Icon size={13} /></span>
    <div className="run-feed-content">
      <header><strong>{entry.title}</strong>{entry.status && <span>{entry.status}</span>}</header>
      {entry.kind === 'command'
        ? <><code>{summary || 'Preparing command…'}</code>{output && <details open={entry.status === 'failed'}><summary>Command output</summary><pre>{output}</pre></details>}</>
        : entry.kind === 'reasoning' && entry.detail
          ? <details><summary>View plan</summary><p>{entry.detail}</p></details>
          : entry.detail && <p>{entry.detail}</p>}
    </div>
  </article>
}
