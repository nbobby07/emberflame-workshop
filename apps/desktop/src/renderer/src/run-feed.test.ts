import { describe, expect, it } from 'vitest'
import { consumeRunStream } from './run-feed'

describe('Codex run feed', () => {
  it('turns JSONL protocol events into readable agent activity', () => {
    const first = consumeRunStream([], '', [
      '{"type":"thread.started","thread_id":"thread-1"}',
      '{"type":"item.completed","item":{"id":"message-1","type":"agent_message","text":"I will scaffold the app."}}',
      '{"type":"item.started","item":{"id":"command-1","type":"command_execution","command":"Get-ChildItem -Force","aggregated_output":"","exit_code":null}}',
      ''
    ].join('\n'), 'stdout')

    expect(first.entries.map((entry) => entry.title)).toEqual(['Codex session started', 'Codex', 'Running command'])
    expect(first.entries.some((entry) => entry.detail?.includes('{"type"'))).toBe(false)

    const second = consumeRunStream(first.entries, first.pending,
      '{"type":"item.completed","item":{"id":"command-1","type":"command_execution","command":"Get-ChildItem -Force","aggregated_output":"README.md","exit_code":0}}\n', 'stdout')
    expect(second.entries.filter((entry) => entry.id === 'command-1')).toHaveLength(1)
    expect(second.entries.at(-1)).toMatchObject({ title: 'Command completed', status: 'completed' })
    expect(second.entries.at(-1)?.detail).toContain('README.md')
  })

  it('buffers JSON split across stream chunks and hides the stdin notice', () => {
    const first = consumeRunStream([], '', 'Reading additional input from stdin...\n{"type":"turn.', 'stdout')
    const second = consumeRunStream(first.entries, first.pending, 'started"}\n', 'stdout')
    expect(second.entries).toMatchObject([{ title: 'Working on this step' }])
  })

  it('shows unstructured stderr diagnostics as warnings, not failed steps', () => {
    const result = consumeRunStream([], '', 'failed to renew cache TTL: stale model cache\n', 'stderr')
    expect(result.entries).toMatchObject([{ kind: 'status', title: 'Agent warning' }])
    expect(result.entries[0]?.status).toBeUndefined()
  })

  it('coalesces repeated Codex model-cache TTL errors into one non-fatal notice', () => {
    const result = consumeRunStream([], '', [
      '2026-07-19T00:40:50Z ERROR codex_models_manager::manager: failed to renew cache TTL: missing field supports_reasoning_summaries',
      '2026-07-19T00:40:52Z ERROR codex_models_manager::manager: failed to renew cache TTL: missing field supports_reasoning_summaries',
      ''
    ].join('\n'), 'stderr')

    expect(result.entries).toHaveLength(1)
    expect(result.entries[0]).toMatchObject({ kind: 'status', title: 'Codex cache notice' })
    expect(result.entries[0]?.status).toBeUndefined()
  })

  it('treats the initial Codex model-cache load error as the same notice', () => {
    const result = consumeRunStream([], '',
      '2026-07-19T00:20:37Z ERROR codex_models_manager::cache: failed to load models cache: missing field `supports_reasoning_summaries`\n',
      'stderr')

    expect(result.entries).toMatchObject([{ kind: 'status', title: 'Codex cache notice' }])
    expect(result.entries[0]?.status).toBeUndefined()
  })

  it('shows worktree file changes as project-relative paths', () => {
    const result = consumeRunStream([], '', JSON.stringify({
      type: 'item.completed',
      item: {
        id: 'files-1', type: 'file_change',
        changes: [{ kind: 'add', path: 'C:\\Users\\Noel\\AppData\\Roaming\\@workshop\\desktop\\worktrees\\cbc7e32c-cdc0-4895-8456-88a1f7265082\\src\\lib\\auth.ts' }]
      }
    }) + '\n', 'stdout')

    expect(result.entries[0]?.detail).toBe('add: src\\lib\\auth.ts')
  })

  it('shows a timed-out command as recoverable while the agent continues', () => {
    const result = consumeRunStream([], '', JSON.stringify({
      type: 'item.completed',
      item: { id: 'command-124', type: 'command_execution', command: 'npm install', aggregated_output: 'command timed out after 120177 milliseconds', exit_code: 124 }
    }) + '\n', 'stdout')

    expect(result.entries[0]).toMatchObject({ title: 'Command timed out — agent continuing', status: 'warning' })
  })
})
