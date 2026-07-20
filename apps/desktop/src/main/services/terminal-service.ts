import { existsSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { delimiter, join } from 'node:path'
import { spawn, type IPty } from 'node-pty'
import type { BrowserWindow } from 'electron'
import type { AgentModelOption, TerminalPreset, TerminalStart } from '@workshop/shared'

export class TerminalService {
  private readonly sessions = new Map<string, IPty>()
  constructor(private readonly getWindow: () => BrowserWindow | null) {}

  detectPresets(): TerminalPreset[] {
    return [
      { id: 'powershell', label: 'PowerShell', command: 'powershell.exe', available: this.commandExists('powershell.exe') },
      { id: 'codex', label: 'Codex', command: 'codex', available: this.commandExists('codex.exe') || this.commandExists('codex') },
      { id: 'claude', label: 'Claude Code', command: 'claude', available: this.commandExists('claude.exe') || this.commandExists('claude') },
      { id: 'gemini', label: 'Gemini', command: 'gemini', available: this.commandExists('gemini.cmd') || this.commandExists('gemini') }
    ]
  }

  detectModels(preset: string): AgentModelOption[] {
    if (preset !== 'codex') return []
    const codexRoot = process.env.CODEX_HOME || join(homedir(), '.codex')
    try {
      return parseCodexModelCache(JSON.parse(readFileSync(join(codexRoot, 'models_cache.json'), 'utf8')))
    } catch {
      // The CLI can still resolve a manually entered model when its cache has
      // not been created yet, so model discovery is intentionally best-effort.
      return []
    }
  }

  start(input: TerminalStart): void {
    this.stop(input.nodeId)
    const command = withInteractiveAgentOptions(input.command, input.preset, input.model, input.reasoningEffort)
    const { file, args } = terminalCommand(command)
    const session = spawn(file, args, {
      name: 'xterm-256color',
      cwd: input.cwd,
      cols: input.cols,
      rows: input.rows,
      env: process.env as Record<string, string>,
      useConpty: process.platform === 'win32'
    })
    session.onData((data) => this.getWindow()?.webContents.send('terminal:output', { nodeId: input.nodeId, data }))
    session.onExit(({ exitCode }) => {
      this.sessions.delete(input.nodeId)
      this.getWindow()?.webContents.send('terminal:exit', { nodeId: input.nodeId, exitCode })
    })
    this.sessions.set(input.nodeId, session)
  }

  write(nodeId: string, data: string): void { this.sessions.get(nodeId)?.write(data) }
  resize(nodeId: string, cols: number, rows: number): void { this.sessions.get(nodeId)?.resize(Math.max(2, cols), Math.max(1, rows)) }
  stop(nodeId: string): void {
    const session = this.sessions.get(nodeId)
    if (session) {
      session.kill()
      this.sessions.delete(nodeId)
    }
  }
  stopAll(): void { for (const id of [...this.sessions.keys()]) this.stop(id) }

  private commandExists(command: string): boolean {
    const paths = (process.env.PATH ?? '').split(delimiter)
    return paths.some((path) => existsSync(join(path, command)))
  }
}

export function parseCodexModelCache(value: unknown): AgentModelOption[] {
  const models = value && typeof value === 'object' && Array.isArray((value as { models?: unknown[] }).models)
    ? (value as { models: unknown[] }).models
    : []
  const options: AgentModelOption[] = []
  for (const raw of models) {
    if (!raw || typeof raw !== 'object') continue
    const model = raw as Record<string, unknown>
    if (typeof model.slug !== 'string' || !model.slug || model.visibility === 'hide') continue
    const levels = Array.isArray(model.supported_reasoning_levels)
      ? model.supported_reasoning_levels.flatMap((level) => {
          if (typeof level === 'string') return [level]
          if (level && typeof level === 'object' && typeof (level as { effort?: unknown }).effort === 'string') return [(level as { effort: string }).effort]
          return []
        })
      : []
    options.push({
      id: model.slug,
      label: typeof model.display_name === 'string' && model.display_name ? model.display_name : model.slug,
      reasoningEfforts: [...new Set(levels)],
      defaultReasoningEffort: typeof model.default_reasoning_level === 'string' ? model.default_reasoning_level : ''
    })
  }
  return options.sort((left, right) => left.label.localeCompare(right.label))
}

export function terminalCommand(command: string): { file: string; args: string[] } {
  const trimmed = command.trim()
  if (!trimmed || trimmed.toLowerCase() === 'powershell.exe') return { file: 'powershell.exe', args: ['-NoLogo'] }
  if (process.platform === 'win32') {
    if (/^(?:cmd(?:\.exe)?)$/i.test(trimmed)) return { file: process.env.ComSpec ?? 'cmd.exe', args: [] }
    // npm-installed CLIs are .cmd shims on Windows and cannot be passed directly to ConPTY.
    return { file: 'powershell.exe', args: ['-NoLogo', '-NoExit', '-Command', trimmed] }
  }
  if (/^[\w.-]+$/.test(trimmed)) return { file: trimmed, args: [] }
  return { file: process.env.SHELL ?? '/bin/sh', args: ['-lc', trimmed] }
}

export function withInteractiveAgentOptions(command: string, preset?: string, model?: string, reasoningEffort?: string): string {
  if (!['codex', 'claude', 'gemini'].includes(preset ?? '')) return command
  const parts = [command.trim()]
  if (model) parts.push('--model', model)
  if (preset === 'codex' && reasoningEffort) parts.push('--config', `model_reasoning_effort=${reasoningEffort}`)
  return parts.join(' ')
}
