import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { agentInvocation, prepareWorkflowInvocation } from './agent-invocation'

const roots: string[] = []
afterEach(() => { for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true }) })

describe('prepareWorkflowInvocation', () => {
  it('prefers a native Windows executable over an extensionless npm shim', () => {
    const first = mkdtempSync(join(tmpdir(), 'workshop-command-'))
    const second = mkdtempSync(join(tmpdir(), 'workshop-command-'))
    roots.push(first, second)
    writeFileSync(join(first, 'codex'), '#!/bin/sh\n')
    writeFileSync(join(second, 'codex.exe'), '')

    const result = prepareWorkflowInvocation({ file: 'codex', args: ['exec'] }, { PATH: `${first};${second}` }, 'win32')
    expect(result).toEqual({ file: join(second, 'codex.exe'), args: ['exec'] })
  })

  it('uses the safe PowerShell npm shim when no native executable exists', () => {
    const root = mkdtempSync(join(tmpdir(), 'workshop-command-'))
    roots.push(root)
    mkdirSync(join(root, 'nested'))
    const shim = join(root, 'codex.ps1')
    writeFileSync(shim, '')

    const result = prepareWorkflowInvocation({ file: 'codex', args: ['exec', 'prompt & text'] }, { PATH: root }, 'win32')
    expect(result.file).toBe('powershell.exe')
    expect(result.args).toEqual(['-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', shim, 'exec', 'prompt & text'])
  })
})

describe('agentInvocation', () => {
  it('passes the selected permission profile to Codex headless mode', () => {
    expect(agentInvocation('codex', 'codex', 'build it', 'workspace-write')).toEqual({
      file: 'codex', args: ['exec', '--json', '--sandbox', 'workspace-write'], stdin: 'build it'
    })
    expect(agentInvocation('codex', 'codex', 'inspect it', 'read-only').args).toContain('read-only')
  })

  it('keeps multiline prompts with command output out of the Windows argument list', () => {
    const prompt = "Build the UI.\nUpstream output: powershell -Command 'npm run build'\n\"quoted value\""
    const invocation = agentInvocation('codex', 'codex', prompt, 'workspace-write')

    expect(invocation.args).toEqual(['exec', '--json', '--sandbox', 'workspace-write'])
    expect(invocation.stdin).toBe(prompt)
  })

  it('routes each Codex step to its selected model and reasoning effort', () => {
    const invocation = agentInvocation('codex', 'codex', 'review it', 'read-only', 'gpt-5.6-terra', 'low')

    expect(invocation.args).toEqual([
      'exec', '--json', '--sandbox', 'read-only',
      '--model', 'gpt-5.6-terra',
      '--config', 'model_reasoning_effort=low'
    ])
    expect(invocation.stdin).toBe('review it')
  })

  it('passes a selected model to Claude without changing its structured stream mode', () => {
    expect(agentInvocation('claude', 'claude', 'build it', 'workspace-write', 'sonnet').args).toEqual([
      '-p', 'build it', '--model', 'sonnet', '--output-format', 'stream-json', '--verbose'
    ])
  })
})
