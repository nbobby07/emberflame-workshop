import { spawn, type ChildProcess } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { createConnection } from 'node:net'
import { join } from 'node:path'
import type { BrowserWindow } from 'electron'
import type { PreviewState } from '@workshop/shared'

type PreviewProcess = { child: ChildProcess; input: { nodeId: string; cwd: string; command: string; preferredPort?: number | null }; state: PreviewState }

export class PreviewService {
  private readonly processes = new Map<string, PreviewProcess>()
  constructor(private readonly getWindow: () => BrowserWindow | null) {}

  async detectScripts(projectRoot: string): Promise<Array<{ name: string; command: string }>> {
    try {
      const pkg = JSON.parse(await readFile(join(projectRoot, 'package.json'), 'utf8')) as { scripts?: Record<string, string>; packageManager?: string }
      const manager = pkg.packageManager?.split('@')[0] ?? 'pnpm'
      return Object.keys(pkg.scripts ?? {}).filter((name) => /^(dev|start|serve|preview)$/.test(name)).map((name) => ({ name, command: `${manager} ${name}` }))
    } catch { return [] }
  }

  async start(input: { nodeId: string; cwd: string; command: string; preferredPort?: number | null }): Promise<PreviewState> {
    await this.stop(input.nodeId)
    const state: PreviewState = { nodeId: input.nodeId, status: 'starting', url: '', port: input.preferredPort ?? null }
    const child = spawn(input.command, {
      cwd: input.cwd,
      shell: true,
      windowsHide: true,
      env: { ...process.env, ...(input.preferredPort ? { PORT: String(input.preferredPort) } : {}) }
    })
    const record: PreviewProcess = { child, input, state }
    this.processes.set(input.nodeId, record)
    this.emit(state)

    const consume = (chunk: Buffer): void => {
      const text = chunk.toString()
      const match = text.match(/https?:\/\/(?:localhost|127\.0\.0\.1):([0-9]{2,5})(?:\/[^\s]*)?/i)
      if (match?.[1]) {
        const port = Number(match[1])
        record.state = { nodeId: input.nodeId, status: 'running', url: `http://127.0.0.1:${port}`, port, output: text.slice(-500) }
        this.emit(record.state)
      } else {
        record.state = { ...record.state, output: text.slice(-500) }
        this.emit(record.state)
      }
    }
    child.stdout?.on('data', consume)
    child.stderr?.on('data', consume)
    child.once('exit', (code) => {
      if (this.processes.get(input.nodeId)?.child !== child) return
      record.state = { ...record.state, status: code === 0 ? 'stopped' : 'failed', output: `Process exited with code ${code ?? 'unknown'}` }
      this.processes.delete(input.nodeId)
      this.emit(record.state)
    })

    if (input.preferredPort && await waitForPort(input.preferredPort, 10_000)) {
      record.state = { nodeId: input.nodeId, status: 'running', url: `http://127.0.0.1:${input.preferredPort}`, port: input.preferredPort }
      this.emit(record.state)
    }
    return record.state
  }

  async stop(nodeId: string): Promise<void> {
    const processRecord = this.processes.get(nodeId)
    if (!processRecord) return
    this.processes.delete(nodeId)
    const pid = processRecord.child.pid
    if (pid && process.platform === 'win32') spawn('taskkill', ['/pid', String(pid), '/t', '/f'], { windowsHide: true })
    else processRecord.child.kill('SIGTERM')
    this.emit({ nodeId, status: 'stopped', url: '', port: null })
  }

  async reload(nodeId: string): Promise<PreviewState> {
    const record = this.processes.get(nodeId)
    if (!record) throw new Error('Preview is not running')
    return this.start(record.input)
  }
  stopAll(): void { for (const id of [...this.processes.keys()]) void this.stop(id) }
  private emit(state: PreviewState): void { this.getWindow()?.webContents.send('preview:state', state) }
}

function waitForPort(port: number, timeoutMs: number): Promise<boolean> {
  const started = Date.now()
  return new Promise((resolve) => {
    const attempt = (): void => {
      const socket = createConnection({ host: '127.0.0.1', port })
      socket.once('connect', () => { socket.destroy(); resolve(true) })
      socket.once('error', () => {
        socket.destroy()
        if (Date.now() - started >= timeoutMs) resolve(false)
        else setTimeout(attempt, 250)
      })
    }
    attempt()
  })
}
