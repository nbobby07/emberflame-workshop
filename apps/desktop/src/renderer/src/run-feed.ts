export type RunFeedEntry = {
  id: string
  kind: 'status' | 'message' | 'command' | 'reasoning' | 'files' | 'error'
  title: string
  detail?: string
  status?: 'running' | 'completed' | 'warning' | 'failed'
}

export function consumeRunStream(
  current: RunFeedEntry[],
  pending: string,
  chunk: string,
  stream: 'stdout' | 'stderr'
): { entries: RunFeedEntry[]; pending: string } {
  const parts = `${pending}${chunk}`.split(/\r?\n/)
  const nextPending = parts.pop() ?? ''
  let entries = current
  for (const line of parts) entries = consumeLine(entries, line, stream)
  return { entries: entries.slice(-200), pending: nextPending }
}

export function flushRunStream(current: RunFeedEntry[], pending: string, stream: 'stdout' | 'stderr' = 'stdout'): RunFeedEntry[] {
  return pending.trim() ? consumeLine(current, pending, stream).slice(-200) : current
}

export function runFeedFromTranscript(transcript: string): RunFeedEntry[] {
  const result = consumeRunStream([], '', transcript.endsWith('\n') ? transcript : `${transcript}\n`, 'stdout')
  return result.entries
}

function consumeLine(current: RunFeedEntry[], rawLine: string, stream: 'stdout' | 'stderr'): RunFeedEntry[] {
  const auditLine = rawLine.trim().match(/^\[[^\]]+\] \[(stdout|stderr)\] ([\s\S]*)$/)
  if (auditLine?.[1] === 'stderr') stream = 'stderr'
  const line = (auditLine?.[2] ?? rawLine).trim()
  if (!line || /reading additional input from stdin/i.test(line)) return current
  if (/codex_models_manager::(?:manager|cache):.*(?:failed to renew cache TTL|failed to load models cache):/i.test(line)) {
    return upsert(current, {
      id: 'codex-model-cache-ttl',
      kind: 'status',
      title: 'Codex cache notice',
      detail: 'Codex could not renew its local model-list cache. This is non-fatal; the agent step can continue.'
    })
  }

  let event: CodexEvent | null = null
  try { event = JSON.parse(line) as CodexEvent } catch { /* human-readable fallback below */ }
  if (!event || typeof event !== 'object') {
    return append(current, {
      // CLIs use stderr for diagnostics and cache notices even when the turn is
      // healthy. The process exit code or a structured error event decides
      // failure; an unstructured stderr line is only a warning.
      kind: 'status',
      title: stream === 'stderr' ? 'Agent warning' : 'Agent output',
      detail: line
    })
  }

  if (event.type === 'thread.started') return append(current, { kind: 'status', title: 'Codex session started', status: 'running' })
  if (event.type === 'turn.started') return append(current, { kind: 'status', title: 'Working on this step', status: 'running' })
  if (event.type === 'turn.completed') return append(current, { kind: 'status', title: 'Agent turn completed', status: 'completed' })
  if (event.type === 'turn.failed' || event.type === 'error') {
    return append(current, { kind: 'error', title: 'Agent failed', detail: errorText(event), status: 'failed' })
  }

  if (event.type === 'item.started' || event.type === 'item.completed' || event.type === 'item.updated') {
    const item = event.item
    if (!item || typeof item !== 'object') return current
    const completed = event.type === 'item.completed'
    if (item.type === 'agent_message' && completed && item.text) {
      return append(current, { id: item.id, kind: 'message', title: 'Codex', detail: item.text, status: 'completed' })
    }
    if (item.type === 'reasoning' && completed) {
      const detail = item.text || item.summary
      if (detail) return append(current, { id: item.id, kind: 'reasoning', title: 'Planning', detail, status: 'completed' })
    }
    if (item.type === 'command_execution') {
      const failed = completed && typeof item.exit_code === 'number' && item.exit_code !== 0
      const output = item.aggregated_output?.trim()
      const timedOut = failed && (item.exit_code === 124 || /timed out after|exit code: 124/i.test(output ?? ''))
      return upsert(current, {
        id: item.id,
        kind: 'command',
        title: timedOut ? 'Command timed out — agent continuing' : failed ? 'Command failed — agent continuing' : completed ? 'Command completed' : 'Running command',
        detail: [humanizeCommand(item.command ?? ''), output].filter(Boolean).join('\n\n'),
        status: failed ? 'warning' : completed ? 'completed' : 'running'
      })
    }
    if (item.type === 'file_change' || item.type === 'file_changes') {
      const detail = item.text || item.summary || describeChanges(item.changes)
      return upsert(current, { id: item.id, kind: 'files', title: completed ? 'Files updated' : 'Updating files', ...(detail ? { detail } : {}), status: completed ? 'completed' : 'running' })
    }
  }

  return current
}

function append(current: RunFeedEntry[], entry: Omit<RunFeedEntry, 'id'> & { id?: string }): RunFeedEntry[] {
  return [...current, { ...entry, id: entry.id ?? `feed-${Date.now()}-${current.length}` }]
}

function upsert(current: RunFeedEntry[], entry: RunFeedEntry): RunFeedEntry[] {
  const index = current.findIndex((candidate) => candidate.id === entry.id)
  if (index < 0) return [...current, entry]
  const next = [...current]
  next[index] = entry
  return next
}

function humanizeCommand(command: string): string {
  return command
    .replace(/^"[^"]*\\powershell\.exe"\s+-Command\s+/i, '')
    .replace(/^"[^"]*\\cmd\.exe"\s+\/c\s+/i, '')
    .replace(/^"|"$/g, '')
    .trim()
}

function describeChanges(changes: unknown): string | undefined {
  if (!Array.isArray(changes)) return undefined
  return changes.map((change) => {
    if (!change || typeof change !== 'object') return String(change)
    const value = change as { path?: unknown; kind?: unknown }
    return `${typeof value.kind === 'string' ? value.kind : 'changed'}: ${typeof value.path === 'string' ? humanizeChangedPath(value.path) : 'file'}`
  }).join('\n')
}

function humanizeChangedPath(path: string): string {
  return path.replace(/^.*[\\/]worktrees[\\/][0-9a-f-]{36}[\\/]/i, '')
}

function errorText(event: CodexEvent): string {
  if (typeof event.message === 'string') return event.message
  if (typeof event.error === 'string') return event.error
  if (event.error && typeof event.error === 'object' && 'message' in event.error && typeof event.error.message === 'string') return event.error.message
  return 'The agent reported an unknown error.'
}

type CodexEvent = {
  type?: string
  message?: string
  error?: string | { message?: string }
  item?: {
    id: string
    type?: string
    text?: string
    summary?: string
    command?: string
    aggregated_output?: string
    exit_code?: number | null
    changes?: unknown
  }
}
