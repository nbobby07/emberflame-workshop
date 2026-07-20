import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { WorkshopStore } from '../store'
import { GitService } from './git-service'
import { PreviewService } from './preview-service'
import { SCHEMA_VERSION } from '@workshop/shared'

const roots: string[] = []
afterEach(() => { for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true }) })

describe('GitService', () => {
  it('reports a useful error for a folder that is not a Git repository', async () => {
    const root = mkdtempSync(join(tmpdir(), 'workshop-git-'))
    roots.push(root)
    const store = new WorkshopStore(join(root, 'data'))
    const service = new GitService(store, join(root, 'worktrees'))

    await expect(service.status(root)).rejects.toThrow('not a Git repository')
    store.close()
  })

  it('reports a useful error when a repository has no initial commit', async () => {
    const root = mkdtempSync(join(tmpdir(), 'workshop-git-'))
    roots.push(root)
    const repo = join(root, 'repo')
    mkdirSync(repo)
    git(repo, ['init'])
    const store = new WorkshopStore(join(root, 'data'))
    const service = new GitService(store, join(root, 'worktrees'))

    await expect(service.createWorktree(repo, 'Fixture', '00000000-0000-4000-8000-000000000001')).rejects.toThrow('has no commits')
    store.close()
  })

  it('creates an isolated run worktree and reports its changes', async () => {
    const root = mkdtempSync(join(tmpdir(), 'workshop-git-'))
    roots.push(root)
    const repo = join(root, 'repo')
    mkdirSync(repo)
    git(repo, ['init', '--initial-branch=main'])
    git(repo, ['config', 'user.email', 'workshop-test@local'])
    git(repo, ['config', 'user.name', 'Workshop Test'])
    writeFileSync(join(repo, 'README.md'), '# Fixture\n')
    git(repo, ['add', '.'])
    git(repo, ['commit', '-m', 'Initial'])

    const store = new WorkshopStore(join(root, 'data'))
    const service = new GitService(store, join(root, 'worktrees'))
    expect((await service.status(repo)).clean).toBe(true)
    const worktree = await service.createWorktree(repo, 'Fixture', '00000000-0000-4000-8000-000000000001')
    writeFileSync(join(worktree.worktreePath, 'feature.txt'), 'ready\n')
    expect(await service.changedFiles(worktree.worktreePath)).toContain('feature.txt')
    const workspaceId = '00000000-0000-4000-8000-000000000002'
    const now = new Date().toISOString()
    store.saveWorkspace({ id: workspaceId, name: 'Fixture', projectRoot: repo, viewport: { x: 0, y: 0, zoom: 1 }, nodes: [], edges: [], schemaVersion: SCHEMA_VERSION, updatedAt: now })
    store.saveRun({ id: '00000000-0000-4000-8000-000000000001', workspaceId, ...worktree, status: 'completed', sequence: 0, startedAt: now, finishedAt: now })
    expect(await service.diff('00000000-0000-4000-8000-000000000001')).toContain('+ready')
    expect(await service.diffSummary(worktree.worktreePath)).toContain('feature.txt')
    await expect(service.applyLocally('00000000-0000-4000-8000-000000000001')).rejects.toThrow('Commit the selected run files')
    await service.commit('00000000-0000-4000-8000-000000000001', 'Add feature', ['feature.txt'])
    await expect(service.pushAndCreateDraftPr('00000000-0000-4000-8000-000000000001', 'Fixture', 'Fixture body')).rejects.toThrow('does not have an origin remote')
    expect(worktree.branch).toMatch(/^workshop\//)
    store.close()
  })
})

describe('PreviewService', () => {
  it('detects a project dev command', async () => {
    const service = new PreviewService(() => null)
    const fixture = join(import.meta.dirname, '../../../test-fixtures/web-app')
    await expect(service.detectScripts(fixture)).resolves.toContainEqual({ name: 'dev', command: 'pnpm dev' })
  })
})

function git(cwd: string, args: string[]): void {
  execFileSync('git', args, { cwd, windowsHide: true, stdio: 'ignore' })
}
