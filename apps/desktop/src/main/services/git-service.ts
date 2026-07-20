import { execFile } from 'node:child_process'
import { mkdir } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { promisify } from 'node:util'
import type { WorkflowRunRecord } from '@workshop/shared'
import { WorkshopStore } from '../store'

const execFileAsync = promisify(execFile)

export class GitService {
  constructor(private readonly store: WorkshopStore, private readonly worktreeRoot: string) {}

  async status(projectRoot: string): Promise<{ clean: boolean; branch: string; files: string[] }> {
    await this.assertRepository(projectRoot)
    const [status, branch] = await Promise.all([
      this.git(projectRoot, ['status', '--porcelain=v1']),
      this.git(projectRoot, ['branch', '--show-current'])
    ])
    const files = status.split(/\r?\n/).filter(Boolean).map((line) => line.slice(3))
    return { clean: files.length === 0, branch: branch.trim(), files }
  }

  async head(projectRoot: string): Promise<string> {
    await this.assertRepository(projectRoot)
    try {
      return (await this.git(projectRoot, ['rev-parse', '--verify', 'HEAD'])).trim()
    } catch {
      throw new Error('This Git repository has no commits. Create an initial commit, make sure the working tree is clean, and run the workflow again.')
    }
  }

  async createWorktree(projectRoot: string, workspaceName: string, runId: string): Promise<{ baseCommit: string; branch: string; worktreePath: string }> {
    const baseCommit = await this.head(projectRoot)
    const date = new Date().toISOString().slice(0, 10).replaceAll('-', '')
    const slug = workspaceName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 28) || 'run'
    const branch = `workshop/${date}-${slug}-${runId.slice(0, 8)}`
    const worktreePath = join(this.worktreeRoot, runId)
    await mkdir(dirname(worktreePath), { recursive: true })
    await this.git(projectRoot, ['worktree', 'add', '-b', branch, worktreePath, baseCommit])
    return { baseCommit, branch, worktreePath }
  }

  async diff(runId: string): Promise<string> {
    const run = this.store.loadRun(runId)
    const tracked = await this.git(run.worktreePath, ['diff', run.baseCommit, '--no-ext-diff', '--binary', '--'])
    const untracked = await this.git(run.worktreePath, ['ls-files', '--others', '--exclude-standard'])
    const patches: string[] = []
    for (const path of untracked.split(/\r?\n/).filter(Boolean)) patches.push(await this.untrackedDiff(run.worktreePath, path))
    return [tracked, ...patches].filter(Boolean).join('\n')
  }

  async changedFiles(worktreePath: string): Promise<string[]> {
    const status = await this.git(worktreePath, ['status', '--porcelain=v1'])
    return status.split(/\r?\n/).filter(Boolean).map((line) => line.slice(3))
  }

  async diffSummary(worktreePath: string): Promise<string> {
    const [tracked, untracked] = await Promise.all([
      this.git(worktreePath, ['diff', 'HEAD', '--stat']),
      this.git(worktreePath, ['ls-files', '--others', '--exclude-standard'])
    ])
    const newFiles = untracked.split(/\r?\n/).filter(Boolean).map((path) => `new file | ${path}`)
    return [tracked.trim(), ...newFiles].filter(Boolean).join('\n')
  }

  async commit(runId: string, message: string, files: string[]): Promise<void> {
    const run = this.store.loadRun(runId)
    if (!message.trim()) throw new Error('Commit message is required')
    if (!files.length) throw new Error('Select at least one file')
    await this.git(run.worktreePath, ['add', '--', ...files])
    await this.git(run.worktreePath, ['commit', '-m', message.trim()])
  }

  async applyLocally(runId: string): Promise<void> {
    const run = this.store.loadRun(runId)
    const workspace = this.store.loadWorkspace(run.workspaceId)
    await this.assertRunHasCommit(run)
    const status = await this.status(workspace.projectRoot)
    if (!status.clean) throw new Error('The active repository must be clean before applying a run')
    await this.git(workspace.projectRoot, ['merge', '--no-ff', run.branch])
  }

  async pushAndCreateDraftPr(runId: string, title: string, body: string): Promise<string> {
    const run = this.store.loadRun(runId)
    await this.assertRunHasCommit(run)
    try {
      await this.git(run.worktreePath, ['remote', 'get-url', 'origin'])
    } catch {
      throw new Error('This repository does not have an origin remote. Add a GitHub remote named origin, then retry Draft PR. You can still use Apply committed to merge the run locally.')
    }
    await this.git(run.worktreePath, ['push', '--set-upstream', 'origin', run.branch])
    const { stdout } = await execFileAsync('gh', ['pr', 'create', '--draft', '--title', title, '--body', body, '--head', run.branch], { cwd: run.worktreePath, windowsHide: true })
    return stdout.trim()
  }

  private async assertRepository(projectRoot: string): Promise<void> {
    try {
      const result = (await this.git(projectRoot, ['rev-parse', '--is-inside-work-tree'])).trim()
      if (result !== 'true') throw new Error('outside work tree')
    } catch {
      throw new Error('The selected folder is not a Git repository. Run git init in that folder, create an initial commit, and then open it again.')
    }
  }

  private async assertRunHasCommit(run: WorkflowRunRecord): Promise<void> {
    const count = Number((await this.git(run.worktreePath, ['rev-list', '--count', `${run.baseCommit}..HEAD`])).trim())
    if (!count) throw new Error('Commit the selected run files before applying locally or creating a PR.')
  }

  private async git(cwd: string, args: string[]): Promise<string> {
    try {
      const { stdout } = await execFileAsync('git', args, { cwd, windowsHide: true, maxBuffer: 20 * 1024 * 1024 })
      return stdout
    } catch (error) {
      const detail = error as { stderr?: string; message?: string }
      throw new Error(detail.stderr?.trim() || detail.message || 'Git command failed')
    }
  }

  private async untrackedDiff(cwd: string, path: string): Promise<string> {
    try {
      const { stdout } = await execFileAsync('git', ['diff', '--no-index', '--no-ext-diff', '--binary', '--', 'NUL', path], { cwd, windowsHide: true, maxBuffer: 20 * 1024 * 1024 })
      return stdout
    } catch (error) {
      const detail = error as { code?: number; stdout?: string; stderr?: string; message?: string }
      if (detail.code === 1 && typeof detail.stdout === 'string') return detail.stdout
      throw new Error(detail.stderr?.trim() || detail.message || `Could not render new file diff for ${path}`)
    }
  }
}
