import { existsSync } from 'node:fs'
import { delimiter, extname, isAbsolute, join } from 'node:path'
import type { PermissionProfile } from '@workshop/shared'

export type AgentInvocation = { file: string; args: string[]; stdin?: string }

export function agentInvocation(
  preset: string,
  command: string,
  prompt: string,
  permissionProfile: PermissionProfile = 'workspace-write',
  model = '',
  reasoningEffort = ''
): AgentInvocation {
  if (preset === 'codex') {
    const sandbox = permissionProfile === 'elevated' ? 'danger-full-access' : permissionProfile
    // Large workflow prompts contain upstream logs, quotes, and newlines. Passing
    // them as an argv value is lossy through npm's Windows PowerShell shim.
    // Codex reads the prompt from stdin when the prompt argument is omitted.
    // Do not add its explicit `-` marker here: Windows PowerShell's npm shim
    // rejects a bare dash before the native Codex process can start.
    const args = ['exec', '--json', '--sandbox', sandbox]
    if (model) args.push('--model', model)
    if (reasoningEffort) args.push('--config', `model_reasoning_effort=${reasoningEffort}`)
    return { file: 'codex', args, stdin: prompt }
  }
  if (preset === 'claude') return { file: 'claude', args: ['-p', prompt, ...(model ? ['--model', model] : []), '--output-format', 'stream-json', '--verbose'] }
  if (preset === 'gemini') return { file: 'gemini', args: ['-p', prompt, ...(model ? ['--model', model] : []), '--output-format', 'stream-json'] }
  if (preset === 'powershell') return { file: 'powershell.exe', args: ['-NoLogo', '-NonInteractive', '-Command', command || prompt] }
  const [file = 'powershell.exe', ...args] = splitCommand(command)
  return { file, args: [...args, prompt] }
}

/** Resolve Windows CLI shims before using child_process.spawn with shell disabled. */
export function prepareWorkflowInvocation(
  invocation: AgentInvocation,
  environment: NodeJS.ProcessEnv = process.env,
  platform: NodeJS.Platform = process.platform
): AgentInvocation {
  if (platform !== 'win32' || extname(invocation.file)) return invocation

  // npm installs a PowerShell shim alongside its .cmd shim. Using -File keeps the
  // prompt as an argument instead of interpolating it into a command string.
  const powerShellShim = findOnPath(invocation.file, ['.ps1'], environment)
  if (powerShellShim) {
    return {
      file: 'powershell.exe',
      args: ['-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', powerShellShim, ...invocation.args],
      ...(invocation.stdin !== undefined ? { stdin: invocation.stdin } : {})
    }
  }

  const native = findOnPath(invocation.file, ['.exe', '.com'], environment)
  if (native) return { ...invocation, file: native }

  return invocation
}

function findOnPath(file: string, suffixes: string[], environment: NodeJS.ProcessEnv): string | null {
  const roots = isAbsolute(file)
    ? ['']
    : (environment.PATH ?? environment.Path ?? '').split(delimiter).map((entry) => entry.replace(/^"|"$/g, '')).filter(Boolean)
  for (const suffix of suffixes) {
    for (const root of roots) {
      const candidate = root ? join(root, `${file}${suffix}`) : `${file}${suffix}`
      if (existsSync(candidate)) return candidate
    }
  }
  return null
}

function splitCommand(command: string): string[] {
  return command.match(/(?:[^\s"]+|"[^"]*")+/g)?.map((part) => part.replace(/^"|"$/g, '')) ?? []
}
