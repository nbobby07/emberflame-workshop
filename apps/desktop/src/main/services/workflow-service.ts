import { spawn, type ChildProcess } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, writeFile } from 'node:fs/promises'
import { delimiter, extname, isAbsolute, join } from 'node:path'
import type { BrowserWindow } from 'electron'
import type { ApprovalRequest, CanvasNodeRecord, StepResult, StepRunRecord, WorkflowEvent, WorkflowPreflightCheck, WorkflowPreflightReport, WorkflowRunRecord, WorkspaceRecord } from '@workshop/shared'
import { randomUUID } from 'node:crypto'
import { validateWorkflowGraph } from '@workshop/shared'
import { GitService } from './git-service'
import { WorkshopStore } from '../store'
import { agentInvocation, prepareWorkflowInvocation } from '../agent-invocation'
import { extractAgentFinalText } from '../agent-output'
import { buildWorkflowPrompt } from '../workflow-prompt'

type ApprovalWaiter = { resolve: (approved: boolean) => void }
type ActiveRun = { cancelled: boolean; children: Set<ChildProcess>; results: Map<string, StepResult> }
type ExecuteOptions = { completed?: Set<string>; startEvent?: 'run.started' | 'run.resumed' }

export class WorkflowService {
  private readonly active = new Map<string, ActiveRun>()
  private readonly approvalWaiters = new Map<string, ApprovalWaiter>()

  constructor(
    private readonly store: WorkshopStore,
    private readonly git: GitService,
    private readonly logsRoot: string,
    private readonly getWindow: () => BrowserWindow | null
  ) {}

  validate(nodes: WorkspaceRecord['nodes'], edges: WorkspaceRecord['edges']): { valid: boolean; errors: string[] } {
    const graph = validateWorkflowGraph(nodes, edges)
    const connected = new Set(edges.filter((edge) => edge.kind === 'control').flatMap((edge) => [edge.source, edge.target]))
    const errors = [...graph.errors]
    for (const node of nodes) {
      if (node.kind === 'agent' && connected.has(node.id) && node.config.preset === 'powershell') errors.push(`${node.title} must use an agent or custom workflow preset`)
      if (node.kind === 'agent' && connected.has(node.id) && !node.config.promptTemplate.trim()) errors.push(`${node.title} needs a workflow prompt`)
    }
    return { valid: errors.length === 0, errors }
  }

  async preflight(workspaceId: string): Promise<WorkflowPreflightReport> {
    const workspace = this.store.loadWorkspace(workspaceId)
    const checks: WorkflowPreflightCheck[] = []
    const validation = this.validate(workspace.nodes, workspace.edges)
    checks.push({
      id: 'graph', label: 'Workflow graph', status: validation.valid ? 'pass' : 'fail',
      detail: validation.valid ? `${workspace.nodes.length} nodes and ${workspace.edges.length} connections are valid.` : validation.errors.join(' ')
    })

    try {
      const status = await this.git.status(workspace.projectRoot)
      await this.git.head(workspace.projectRoot)
      checks.push({ id: 'git', label: 'Git repository', status: 'pass', detail: `Ready on branch ${status.branch || '(detached)'}.` })
      checks.push({
        id: 'git-clean', label: 'Working tree', status: status.clean ? 'pass' : 'warn',
        detail: status.clean ? 'Clean. The run will start from the current HEAD.' : `${status.files.length} uncommitted path${status.files.length === 1 ? '' : 's'} will not be included unless committed.`
      })
    } catch (error) {
      checks.push({ id: 'git', label: 'Git repository', status: 'fail', detail: error instanceof Error ? error.message : String(error) })
    }

    const agents = workspace.nodes.filter((node): node is Extract<CanvasNodeRecord, { kind: 'agent' }> => node.kind === 'agent')
    if (!agents.length) checks.push({ id: 'agents', label: 'Agent steps', status: 'fail', detail: 'Add at least one agent node.' })
    const required = new Map<string, string>()
    for (const agent of agents) {
      if (agent.config.preset === 'powershell') continue
      const command = agent.config.preset === 'custom' ? firstCommand(agent.config.command) : agent.config.preset
      if (command) required.set(command, agent.config.preset === 'custom' ? 'Custom adapter' : `${capitalize(agent.config.preset)} CLI`)
    }
    for (const [command, label] of required) {
      const available = commandAvailable(command)
      checks.push({ id: `adapter-${command}`, label, status: available ? 'pass' : 'fail', detail: available ? `${command} is available on PATH.` : `${command} was not found on PATH.` })
    }
    const routedAgents = agents.filter((agent) => ['codex', 'claude', 'gemini'].includes(agent.config.preset))
    if (routedAgents.length) {
      const pinned = routedAgents.filter((agent) => agent.config.model)
      const routing = routedAgents.map((agent) => {
        const model = agent.config.model || 'CLI default'
        return `${agent.title}: ${model}${agent.config.reasoningEffort ? ` / ${agent.config.reasoningEffort}` : ''}`
      }).join(' · ')
      checks.push({
        id: 'agent-models',
        label: 'Agent model routing',
        status: pinned.length ? 'pass' : 'warn',
        detail: `${pinned.length}/${routedAgents.length} agent${routedAgents.length === 1 ? '' : 's'} pinned. ${routing}`
      })
    }
    if (agents.some((agent) => agent.config.preset === 'codex') && commandAvailable('codex')) {
      const auth = await probeCommand(prepareWorkflowInvocation({ file: 'codex', args: ['login', 'status'] }))
      checks.push({ id: 'auth-codex', label: 'Codex authentication', status: auth.ok ? 'pass' : 'fail', detail: auth.ok ? auth.output || 'Existing Codex login is ready.' : auth.output || 'Codex is not logged in. Run codex login before starting.' })
    }

    const packageManager = detectPackageManager(workspace.projectRoot)
    if (existsSync(join(workspace.projectRoot, 'package.json')) || packageManager) {
      const manager = packageManager ?? 'npm'
      const available = commandAvailable(manager)
      checks.push({ id: 'package-manager', label: 'Package manager', status: available ? 'pass' : 'fail', detail: available ? `${manager} matches the project metadata.` : `${manager} is required but was not found on PATH.` })
    }

    const approvalCount = workspace.nodes.filter((node) => node.kind === 'approval' || node.kind === 'agent' && node.config.permissionProfile === 'elevated').length
    return {
      ready: !checks.some((check) => check.status === 'fail'),
      packageManager,
      estimatedAgentRuns: agents.reduce((total, agent) => total + agent.config.retries + 1, 0),
      approvalCount,
      checks
    }
  }

  openRunTerminal(runId: string): void {
    const run = this.store.loadRun(runId)
    const escaped = run.worktreePath.replaceAll("'", "''")
    const terminal = spawn('powershell.exe', ['-NoLogo', '-NoExit', '-Command', `Set-Location -LiteralPath '${escaped}'`], { cwd: run.worktreePath, windowsHide: false, detached: true, stdio: 'ignore' })
    terminal.unref()
  }

  async start(workspaceId: string, allowDirty = false): Promise<WorkflowRunRecord> {
    const workspace = this.store.loadWorkspace(workspaceId)
    const graph = validateWorkflowGraph(workspace.nodes, workspace.edges)
    const validation = this.validate(workspace.nodes, workspace.edges)
    if (!validation.valid) throw new Error(validation.errors.join('\n'))
    const gitStatus = await this.git.status(workspace.projectRoot)
    if (!gitStatus.clean && !allowDirty) throw new Error(`Repository has uncommitted changes:\n${gitStatus.files.join('\n')}`)

    const id = randomUUID()
    const worktree = await this.git.createWorktree(workspace.projectRoot, workspace.name, id)
    const run: WorkflowRunRecord = {
      id,
      workspaceId,
      ...worktree,
      status: 'queued',
      sequence: 0,
      startedAt: new Date().toISOString(),
      finishedAt: null
    }
    this.store.saveRun(run)
    this.active.set(id, { cancelled: false, children: new Set(), results: new Map() })
    void this.execute(workspace, run, graph.order)
    return run
  }

  cancel(runId: string): void {
    const active = this.active.get(runId)
    if (!active) return
    active.cancelled = true
    for (const child of active.children) terminateChildTree(child)
    for (const approval of this.store.listApprovals(runId).filter((item) => item.status === 'pending')) this.approvalWaiters.get(approval.id)?.resolve(false)
    const run = this.store.loadRun(runId)
    this.store.saveRun({ ...run, status: 'cancelled', finishedAt: new Date().toISOString() })
    this.emit(runId, 'run.cancelled', undefined, {})
  }

  async retry(runId: string, nodeId: string): Promise<void> {
    const run = this.store.loadRun(runId)
    const workspace = this.store.loadWorkspace(run.workspaceId)
    const node = workspace.nodes.find((candidate) => candidate.id === nodeId)
    if (!node || node.kind !== 'agent') throw new Error('Retry target is not an agent node')
    if (this.active.has(runId)) throw new Error('This workflow is already running')
    if (run.status !== 'failed' && run.status !== 'interrupted' && run.status !== 'blocked') throw new Error(`A ${run.status} workflow cannot be resumed`)
    const graph = validateWorkflowGraph(workspace.nodes, workspace.edges)
    if (!graph.valid) throw new Error(graph.errors.join('\n'))
    const resume = buildResumeState(this.store.listStepRuns(runId), this.store.listApprovals(runId), nodeId)
    const target = resume.latestSteps.get(nodeId)
    if (!target || (target.status !== 'failed' && target.status !== 'interrupted' && target.status !== 'blocked')) {
      throw new Error('The selected agent does not have a failed or interrupted step to resume')
    }
    const active: ActiveRun = { cancelled: false, children: new Set(), results: resume.results }
    this.active.set(runId, active)
    const queued = this.store.saveRun({ ...run, status: 'queued', finishedAt: null })
    this.emit(runId, 'run.resume_requested', nodeId, { nodeId, title: node.title })
    void this.execute(workspace, queued, graph.order, { completed: resume.completed, startEvent: 'run.resumed' })
  }

  listApprovals(runId: string): ApprovalRequest[] { return this.store.listApprovals(runId) }

  resolveApproval(requestId: string, approved: boolean): void {
    const request = this.store.loadApproval(requestId)
    if (request.status !== 'pending') return
    this.store.saveApproval({ ...request, status: approved ? 'approved' : 'rejected', resolvedAt: new Date().toISOString() })
    this.approvalWaiters.get(requestId)?.resolve(approved)
    this.approvalWaiters.delete(requestId)
    this.emit(request.runId, approved ? 'approval.approved' : 'approval.rejected', request.nodeId, { requestId })
  }

  private async execute(workspace: WorkspaceRecord, initialRun: WorkflowRunRecord, order: string[], options: ExecuteOptions = {}): Promise<void> {
    const active = this.active.get(initialRun.id)
    if (!active) return
    let run = this.store.saveRun({ ...initialRun, status: 'running' })
    this.emit(run.id, options.startEvent ?? 'run.started', undefined, run)
    try {
      const nodes = new Map(workspace.nodes.map((node) => [node.id, node]))
      const rank = new Map(order.map((id, index) => [id, index]))
      const predecessors = new Map(workspace.nodes.map((node) => [node.id, [] as string[]]))
      for (const edge of workspace.edges.filter((edge) => edge.kind === 'control')) predecessors.get(edge.target)?.push(edge.source)
      const completed = new Set(options.completed ?? [])
      const pending = new Set(order.filter((id) => !completed.has(id)))
      while (pending.size > 0) {
        if (active.cancelled) return
        const ready = [...pending]
          .filter((id) => (predecessors.get(id) ?? []).every((dependency) => completed.has(dependency)))
          .sort((a, b) => (rank.get(a) ?? 0) - (rank.get(b) ?? 0))
        if (!ready.length) throw new Error('Workflow scheduler reached an invalid dependency state')
        const firstMutating = ready.find((id) => {
          const candidate = nodes.get(id)
          return candidate?.kind === 'agent' && candidate.config.mutatesWorkspace
        })
        const batch = firstMutating ? [firstMutating] : ready
        await Promise.all(batch.map(async (nodeId) => {
          const node = nodes.get(nodeId)
          if (!node) return
          await this.executeNode(run, workspace, node, active)
          pending.delete(nodeId)
          completed.add(nodeId)
        }))
      }
      run = this.store.saveRun({ ...this.store.loadRun(run.id), status: 'completed', finishedAt: new Date().toISOString() })
      this.emit(run.id, 'run.completed', undefined, run)
    } catch (error) {
      if (active.cancelled) return
      run = this.store.saveRun({ ...this.store.loadRun(run.id), status: 'failed', finishedAt: new Date().toISOString() })
      this.emit(run.id, 'run.failed', undefined, { message: error instanceof Error ? error.message : String(error) })
    } finally {
      this.active.delete(run.id)
    }
  }

  private async executeNode(run: WorkflowRunRecord, workspace: WorkspaceRecord, node: CanvasNodeRecord, active: ActiveRun): Promise<void> {
    if (node.kind === 'approval') {
      const approved = await this.requestApproval(run, node.id, node.config.reason, 'workflow')
      if (!approved) throw new Error(`Approval rejected: ${node.title}`)
      return
    }
    if (node.kind === 'agent') {
      if (node.config.preset === 'powershell' || !node.config.promptTemplate.trim()) {
        this.emit(run.id, 'step.skipped', node.id, { reason: 'No workflow adapter or prompt configured' })
        return
      }
      if (node.config.permissionProfile === 'elevated') {
        const approved = await this.requestApproval(run, node.id, `Allow elevated agent step: ${node.title}`, 'elevated-agent')
        if (!approved) throw new Error(`Elevated step rejected: ${node.title}`)
      }
      const result = await this.executeAgent(run, workspace, node, active)
      active.results.set(node.id, result)
      if (result.status !== 'completed') throw new Error(result.finalText || `Step failed: ${node.title}`)
      return
    }
    this.emit(run.id, 'step.completed', node.id, { kind: node.kind })
  }

  private async requestApproval(run: WorkflowRunRecord, nodeId: string, reason: string, scope: string): Promise<boolean> {
    const request: ApprovalRequest = {
      id: randomUUID(), runId: run.id, nodeId, reason, scope, status: 'pending', createdAt: new Date().toISOString(), resolvedAt: null
    }
    this.store.saveApproval(request)
    this.store.saveRun({ ...this.store.loadRun(run.id), status: 'paused' })
    this.emit(run.id, 'approval.requested', nodeId, request)
    const approved = await new Promise<boolean>((resolve) => this.approvalWaiters.set(request.id, { resolve }))
    this.store.saveRun({ ...this.store.loadRun(run.id), status: approved ? 'running' : 'blocked' })
    return approved
  }

  private async executeAgent(run: WorkflowRunRecord, workspace: WorkspaceRecord, node: Extract<CanvasNodeRecord, { kind: 'agent' }>, active: ActiveRun): Promise<StepResult> {
    let lastResult: StepResult | null = null
    for (let attempt = 0; attempt <= node.config.retries; attempt += 1) {
      if (active.cancelled) throw new Error('Run cancelled')
      this.emit(run.id, 'step.started', node.id, { attempt, title: node.title })
      const startedAt = new Date().toISOString()
      const stepId = randomUUID()
      this.store.saveStepRun({ id: stepId, runId: run.id, nodeId: node.id, attempt, status: 'running', result: null, createdAt: startedAt, updatedAt: startedAt })
      const runLogDir = join(this.logsRoot, run.id)
      await mkdir(runLogDir, { recursive: true })
      const logPath = join(runLogDir, `${node.id}-${attempt}.log`)
      const prompt = buildWorkflowPrompt(workspace, node, active.results)
      const invocation = prepareWorkflowInvocation(agentInvocation(
        node.config.preset,
        node.config.command,
        prompt,
        node.config.permissionProfile,
        node.config.model,
        node.config.reasoningEffort
      ))
      const execution = await this.spawnCaptured(invocation.file, invocation.args, invocation.stdin, run.worktreePath, active, (stream, data) => {
        this.emit(run.id, 'step.output', node.id, { attempt, stream, data })
      })
      await writeFile(logPath, execution.output, 'utf8')
      const changedFiles = await this.git.changedFiles(run.worktreePath)
      const diffSummary = await this.git.diffSummary(run.worktreePath)
      const finishedAt = new Date().toISOString()
      const cancelled = active.cancelled
      lastResult = {
        status: cancelled ? 'cancelled' : execution.exitCode === 0 ? 'completed' : 'failed',
        exitCode: cancelled ? null : execution.exitCode,
        finalText: cancelled ? 'Cancelled by the user.' : extractAgentFinalText(node.config.preset, execution.output),
        changedFiles,
        diffSummary,
        artifacts: [],
        previewUrls: workspace.nodes.flatMap((candidate) => candidate.kind === 'preview' && candidate.config.url ? [candidate.config.url] : []),
        logPath,
        startedAt,
        finishedAt
      }
      this.store.saveStepRun({ id: stepId, runId: run.id, nodeId: node.id, attempt, status: lastResult.status, result: lastResult, createdAt: startedAt, updatedAt: finishedAt })
      this.emit(run.id, cancelled ? 'step.cancelled' : execution.exitCode === 0 ? 'step.completed' : 'step.failed', node.id, lastResult)
      if (cancelled) return lastResult
      if (execution.exitCode === 0) return lastResult
      if (attempt < node.config.retries) await new Promise((resolve) => setTimeout(resolve, Math.min(10_000, 2_000 * (attempt + 1))))
    }
    return lastResult!
  }

  private spawnCaptured(
    file: string,
    args: string[],
    stdin: string | undefined,
    cwd: string,
    active: ActiveRun,
    onOutput: (stream: 'stdout' | 'stderr', data: string) => void
  ): Promise<{ exitCode: number; output: string }> {
    return new Promise((resolve) => {
      const child = spawn(file, args, {
        cwd,
        windowsHide: true,
        shell: false,
        env: filteredEnvironment(),
        stdio: [stdin === undefined ? 'ignore' : 'pipe', 'pipe', 'pipe']
      })
      if (stdin !== undefined) child.stdin?.end(stdin)
      active.children.add(child)
      let output = ''
      let settled = false
      const finish = (exitCode: number): void => {
        if (settled) return
        settled = true
        active.children.delete(child)
        resolve({ exitCode, output })
      }
      const consume = (stream: 'stdout' | 'stderr') => (chunk: Buffer): void => {
        const data = chunk.toString()
        output += `[${new Date().toISOString()}] [${stream}] ${data}`
        onOutput(stream, data)
      }
      child.stdout?.on('data', consume('stdout'))
      child.stderr?.on('data', consume('stderr'))
      child.once('error', (error) => { output += `\n${error.message}`; finish(1) })
      child.once('exit', (code) => finish(code ?? 1))
    })
  }

  private emit(runId: string, type: string, nodeId: string | undefined, payload: unknown): void {
    const run = this.store.loadRun(runId)
    const sequence = run.sequence + 1
    this.store.saveRun({ ...run, sequence })
    const event: WorkflowEvent = { runId, sequence, type, ...(nodeId ? { nodeId } : {}), payload, createdAt: new Date().toISOString() }
    this.getWindow()?.webContents.send('workflow:event', event)
  }
}

export function buildResumeState(
  steps: StepRunRecord[],
  approvals: ApprovalRequest[],
  retryNodeId: string
): { completed: Set<string>; results: Map<string, StepResult>; latestSteps: Map<string, StepRunRecord> } {
  const latestSteps = new Map<string, StepRunRecord>()
  for (const step of steps) {
    const current = latestSteps.get(step.nodeId)
    if (!current || Date.parse(step.updatedAt) >= Date.parse(current.updatedAt)) latestSteps.set(step.nodeId, step)
  }

  const completed = new Set<string>()
  const results = new Map<string, StepResult>()
  for (const [nodeId, step] of latestSteps) {
    if (nodeId === retryNodeId || step.status !== 'completed' || !step.result) continue
    completed.add(nodeId)
    results.set(nodeId, step.result)
  }
  for (const approval of approvals) {
    if (approval.status === 'approved' && approval.nodeId !== retryNodeId) completed.add(approval.nodeId)
  }
  return { completed, results, latestSteps }
}

function filteredEnvironment(): NodeJS.ProcessEnv {
  const allowed = ['PATH', 'Path', 'PATHEXT', 'SYSTEMROOT', 'SystemRoot', 'WINDIR', 'TEMP', 'TMP', 'USERPROFILE', 'HOMEDRIVE', 'HOMEPATH', 'APPDATA', 'LOCALAPPDATA', 'COMSPEC', 'TERM', 'COLORTERM', 'CODEX_HOME', 'CLAUDE_CONFIG_DIR', 'GEMINI_CLI_HOME']
  return Object.fromEntries(allowed.flatMap((key) => process.env[key] ? [[key, process.env[key]]] : []))
}

function terminateChildTree(child: ChildProcess): void {
  if (process.platform === 'win32' && child.pid) spawn('taskkill', ['/pid', String(child.pid), '/t', '/f'], { windowsHide: true })
  else child.kill('SIGTERM')
}

function detectPackageManager(projectRoot: string): WorkflowPreflightReport['packageManager'] {
  if (existsSync(join(projectRoot, 'pnpm-lock.yaml'))) return 'pnpm'
  if (existsSync(join(projectRoot, 'yarn.lock'))) return 'yarn'
  if (existsSync(join(projectRoot, 'bun.lockb')) || existsSync(join(projectRoot, 'bun.lock'))) return 'bun'
  if (existsSync(join(projectRoot, 'package-lock.json'))) return 'npm'
  return existsSync(join(projectRoot, 'package.json')) ? 'npm' : null
}

function firstCommand(command: string): string {
  return command.trim().match(/^(?:"([^"]+)"|'([^']+)'|([^\s]+))/)?.slice(1).find(Boolean) ?? ''
}

function commandAvailable(command: string): boolean {
  if (!command) return false
  if (isAbsolute(command)) return existsSync(command)
  const extensions = extname(command) ? [''] : process.platform === 'win32' ? ['', '.exe', '.cmd', '.bat', '.ps1'] : ['']
  const paths = (process.env.PATH ?? process.env.Path ?? '').split(delimiter).map((entry) => entry.replace(/^"|"$/g, '')).filter(Boolean)
  return paths.some((root) => extensions.some((extension) => existsSync(join(root, `${command}${extension}`))))
}

function capitalize(value: string): string { return value.charAt(0).toUpperCase() + value.slice(1) }

function probeCommand(invocation: { file: string; args: string[] }): Promise<{ ok: boolean; output: string }> {
  return new Promise((resolve) => {
    const child = spawn(invocation.file, invocation.args, { windowsHide: true, shell: false, env: filteredEnvironment(), stdio: ['ignore', 'pipe', 'pipe'] })
    let output = ''
    let settled = false
    let timer: ReturnType<typeof setTimeout> | null = null
    const finish = (ok: boolean): void => {
      if (settled) return
      settled = true
      if (timer) clearTimeout(timer)
      resolve({ ok, output: output.trim().slice(-500) })
    }
    child.stdout?.on('data', (chunk: Buffer) => { output += chunk.toString() })
    child.stderr?.on('data', (chunk: Buffer) => { output += chunk.toString() })
    child.once('error', (error) => { output += error.message; finish(false) })
    child.once('exit', (code) => finish(code === 0))
    timer = setTimeout(() => { terminateChildTree(child); finish(false) }, 5_000)
  })
}
