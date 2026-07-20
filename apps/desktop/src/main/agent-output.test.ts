import { describe, expect, it } from 'vitest'
import { extractAgentFinalText } from './agent-output'

describe('extractAgentFinalText', () => {
  it('keeps only the final Codex response instead of raw JSONL and command logs', () => {
    const output = [
      '[2026-01-01T00:00:00Z] [stdout] {"type":"item.completed","item":{"type":"command_execution","aggregated_output":"huge log"}}',
      '{"type":"item.completed","item":{"type":"agent_message","text":"Implemented and verified the feature."}}',
      '{"type":"turn.completed"}'
    ].join('\n')
    expect(extractAgentFinalText('codex', output)).toBe('Implemented and verified the feature.')
  })

  it('uses a bounded readable fallback for an unstructured adapter', () => {
    expect(extractAgentFinalText('custom', '[date] [stdout] useful output\n')).toBe('useful output')
  })
})
