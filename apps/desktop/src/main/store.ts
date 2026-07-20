import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import type { ApprovalRequest, StepRunRecord, WorkflowRunRecord, WorkspaceRecord, WorkspaceSummary } from '@workshop/shared'
import { approvalRequestSchema, stepRunSchema, workflowRunSchema, workspaceSchema } from '@workshop/shared'

export class WorkshopStore {
  private readonly db: DatabaseSync

  constructor(userDataPath: string) {
    mkdirSync(userDataPath, { recursive: true })
    this.db = new DatabaseSync(join(userDataPath, 'workshop.sqlite'))
    this.db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;')
    this.migrate()
    this.interruptRunningRecords()
  }

  private migrate(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS workspaces (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        project_root TEXT NOT NULL UNIQUE,
        payload TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS workflow_runs (
        id TEXT PRIMARY KEY,
        workspace_id TEXT NOT NULL,
        payload TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY(workspace_id) REFERENCES workspaces(id)
      );
      CREATE TABLE IF NOT EXISTS approvals (
        id TEXT PRIMARY KEY,
        run_id TEXT NOT NULL,
        payload TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS step_runs (
        id TEXT PRIMARY KEY,
        run_id TEXT NOT NULL,
        node_id TEXT NOT NULL,
        payload TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY(run_id) REFERENCES workflow_runs(id)
      );
    `)
  }

  private interruptRunningRecords(): void {
    const rows = this.db.prepare('SELECT id, payload FROM workflow_runs').all() as Array<{ id: string; payload: string }>
    const update = this.db.prepare('UPDATE workflow_runs SET payload = ?, updated_at = ? WHERE id = ?')
    for (const row of rows) {
      const run = workflowRunSchema.parse(JSON.parse(row.payload))
      if (run.status === 'running' || run.status === 'queued' || run.status === 'paused') {
        const interrupted: WorkflowRunRecord = { ...run, status: 'interrupted', finishedAt: new Date().toISOString() }
        update.run(JSON.stringify(interrupted), interrupted.finishedAt, run.id)
      }
    }
    const stepRows = this.db.prepare('SELECT id, payload FROM step_runs').all() as Array<{ id: string; payload: string }>
    const updateStep = this.db.prepare('UPDATE step_runs SET payload = ?, updated_at = ? WHERE id = ?')
    for (const row of stepRows) {
      const step = stepRunSchema.parse(JSON.parse(row.payload))
      if (step.status === 'running' || step.status === 'awaiting-approval') {
        const now = new Date().toISOString()
        updateStep.run(JSON.stringify({ ...step, status: 'interrupted', updatedAt: now }), now, step.id)
      }
    }
  }

  saveWorkspace(workspace: WorkspaceRecord): WorkspaceRecord {
    const parsed = workspaceSchema.parse(workspace)
    this.db.prepare(`
      INSERT INTO workspaces (id, name, project_root, payload, updated_at)
      VALUES (@id, @name, @projectRoot, @payload, @updatedAt)
      ON CONFLICT(id) DO UPDATE SET name=excluded.name, project_root=excluded.project_root, payload=excluded.payload, updated_at=excluded.updated_at
    `).run({ id: parsed.id, name: parsed.name, projectRoot: parsed.projectRoot, payload: JSON.stringify(parsed), updatedAt: parsed.updatedAt })
    return parsed
  }

  loadWorkspace(id: string): WorkspaceRecord {
    const row = this.db.prepare('SELECT payload FROM workspaces WHERE id = ?').get(id) as { payload: string } | undefined
    if (!row) throw new Error('Workspace not found')
    return workspaceSchema.parse(JSON.parse(row.payload))
  }

  findWorkspaceByRoot(projectRoot: string): WorkspaceRecord | null {
    const row = this.db.prepare('SELECT payload FROM workspaces WHERE project_root = ?').get(projectRoot) as { payload: string } | undefined
    return row ? workspaceSchema.parse(JSON.parse(row.payload)) : null
  }

  listWorkspaces(): WorkspaceSummary[] {
    return (this.db.prepare('SELECT payload FROM workspaces ORDER BY updated_at DESC').all() as Array<{ payload: string }>).map((row) => {
      const workspace = workspaceSchema.parse(JSON.parse(row.payload))
      return { id: workspace.id, name: workspace.name, projectRoot: workspace.projectRoot, updatedAt: workspace.updatedAt }
    })
  }

  saveRun(run: WorkflowRunRecord): WorkflowRunRecord {
    const parsed = workflowRunSchema.parse(run)
    const now = new Date().toISOString()
    this.db.prepare(`
      INSERT INTO workflow_runs (id, workspace_id, payload, updated_at) VALUES (?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET payload=excluded.payload, updated_at=excluded.updated_at
    `).run(parsed.id, parsed.workspaceId, JSON.stringify(parsed), now)
    return parsed
  }

  loadRun(id: string): WorkflowRunRecord {
    const row = this.db.prepare('SELECT payload FROM workflow_runs WHERE id = ?').get(id) as { payload: string } | undefined
    if (!row) throw new Error('Workflow run not found')
    return workflowRunSchema.parse(JSON.parse(row.payload))
  }

  listRuns(workspaceId: string): WorkflowRunRecord[] {
    return (this.db.prepare('SELECT payload FROM workflow_runs WHERE workspace_id = ? ORDER BY updated_at DESC').all(workspaceId) as Array<{ payload: string }>).map((row) => workflowRunSchema.parse(JSON.parse(row.payload)))
  }

  saveStepRun(step: StepRunRecord): StepRunRecord {
    const parsed = stepRunSchema.parse(step)
    this.db.prepare(`
      INSERT INTO step_runs (id, run_id, node_id, payload, updated_at) VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET payload=excluded.payload, updated_at=excluded.updated_at
    `).run(parsed.id, parsed.runId, parsed.nodeId, JSON.stringify(parsed), parsed.updatedAt)
    return parsed
  }

  listStepRuns(runId: string): StepRunRecord[] {
    return (this.db.prepare('SELECT payload FROM step_runs WHERE run_id = ? ORDER BY updated_at').all(runId) as Array<{ payload: string }>).map((row) => stepRunSchema.parse(JSON.parse(row.payload)))
  }

  saveApproval(request: ApprovalRequest): ApprovalRequest {
    const parsed = approvalRequestSchema.parse(request)
    const now = new Date().toISOString()
    this.db.prepare(`
      INSERT INTO approvals (id, run_id, payload, updated_at) VALUES (?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET payload=excluded.payload, updated_at=excluded.updated_at
    `).run(parsed.id, parsed.runId, JSON.stringify(parsed), now)
    return parsed
  }

  loadApproval(id: string): ApprovalRequest {
    const row = this.db.prepare('SELECT payload FROM approvals WHERE id = ?').get(id) as { payload: string } | undefined
    if (!row) throw new Error('Approval request not found')
    return approvalRequestSchema.parse(JSON.parse(row.payload))
  }

  listApprovals(runId: string): ApprovalRequest[] {
    return (this.db.prepare('SELECT payload FROM approvals WHERE run_id = ? ORDER BY updated_at').all(runId) as Array<{ payload: string }>).map((row) => approvalRequestSchema.parse(JSON.parse(row.payload)))
  }

  close(): void { this.db.close() }
}
