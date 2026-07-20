import { describe, expect, it } from 'vitest'
import { parseCodexModelCache, withInteractiveAgentOptions } from './terminal-service'

describe('parseCodexModelCache', () => {
  it('returns visible models with their supported reasoning choices', () => {
    expect(parseCodexModelCache({ models: [
      {
        slug: 'gpt-5.6-terra', display_name: 'GPT-5.6-Terra', visibility: 'list',
        default_reasoning_level: 'medium',
        supported_reasoning_levels: [{ effort: 'low' }, { effort: 'medium' }, { effort: 'high' }]
      },
      { slug: 'hidden', display_name: 'Hidden', visibility: 'hide' }
    ] })).toEqual([{
      id: 'gpt-5.6-terra', label: 'GPT-5.6-Terra',
      reasoningEfforts: ['low', 'medium', 'high'], defaultReasoningEffort: 'medium'
    }])
  })

  it('handles a missing or malformed cache without exposing bad entries', () => {
    expect(parseCodexModelCache(null)).toEqual([])
    expect(parseCodexModelCache({ models: [{ display_name: 'No slug' }] })).toEqual([])
  })
})

describe('withInteractiveAgentOptions', () => {
  it('launches an interactive Codex session with the selected model and effort', () => {
    expect(withInteractiveAgentOptions('codex', 'codex', 'gpt-5.6-luna', 'medium')).toBe(
      'codex --model gpt-5.6-luna --config model_reasoning_effort=medium'
    )
  })

  it('does not alter non-agent terminal commands', () => {
    expect(withInteractiveAgentOptions('powershell.exe', 'powershell', 'ignored', 'high')).toBe('powershell.exe')
  })
})
