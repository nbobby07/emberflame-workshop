export function extractAgentFinalText(preset: string, output: string): string {
  let finalText = ''
  const readable: string[] = []

  for (const rawLine of output.split(/\r?\n/)) {
    const line = rawLine.replace(/^\[[^\]]+\] \[(?:stdout|stderr)\] /, '').trim()
    if (!line || /reading additional input from stdin/i.test(line) || /codex_models_manager::(?:manager|cache):/i.test(line)) continue
    try {
      const event = JSON.parse(line) as Record<string, unknown>
      const item = event.item && typeof event.item === 'object' ? event.item as Record<string, unknown> : null
      if (preset === 'codex' && event.type === 'item.completed' && item?.type === 'agent_message' && typeof item.text === 'string') finalText = item.text
      if (preset === 'claude' && event.type === 'result' && typeof event.result === 'string') finalText = event.result
      if (preset === 'gemini' && event.type === 'result') {
        if (typeof event.result === 'string') finalText = event.result
        else if (typeof event.response === 'string') finalText = event.response
      }
      continue
    } catch {
      readable.push(line)
    }
  }

  if (finalText.trim()) return finalText.trim().slice(0, 6_000)
  const fallback = readable.join('\n').trim()
  return fallback ? fallback.slice(-4_000) : 'Agent exited without a final response.'
}
