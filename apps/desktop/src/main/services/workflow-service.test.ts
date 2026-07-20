import { describe, expect, it } from 'vitest'
import type { ApprovalRequest, StepResult, StepRunRecord } from '@workshop/shared'
import { buildResumeState } from './workflow-service'

const runId = '00000000-0000-4000-8000-000000000001'
const completedNode = '00000000-0000-4000-8000-000000000002'
const failedNode = '00000000-0000-4000-8000-000000000003'
const approvalNode = '00000000-0000-4000-8000-000000000004'

describe('workflow resume state', () => {
  it('retains completed results, skips approved gates, and retries the failed node', () => {
    const completedResult = result('completed', 'backend complete')
    const steps: StepRunRecord[] = [
      step(completedNode, 'completed', completedResult, '2026-07-18T10:00:00.000Z'),
      step(failedNode, 'failed', result('failed', 'cache failed'), '2026-07-18T10:01:00.000Z')
    ]
    const approvals: ApprovalRequest[] = [{
      id: '00000000-0000-4000-8000-000000000005', runId, nodeId: approvalNode,
      reason: 'Review', scope: 'workflow', status: 'approved',
      createdAt: '2026-07-18T10:00:00.000Z', resolvedAt: '2026-07-18T10:00:10.000Z'
    }]

    const resume = buildResumeState(steps, approvals, failedNode)

    expect([...resume.completed]).toEqual([completedNode, approvalNode])
    expect(resume.results.get(completedNode)).toBe(completedResult)
    expect(resume.completed.has(failedNode)).toBe(false)
    expect(resume.latestSteps.get(failedNode)?.status).toBe('failed')
  })

  it('uses only the latest attempt when deciding which agents are complete', () => {
    const steps: StepRunRecord[] = [
      step(completedNode, 'completed', result('completed', 'old success'), '2026-07-18T10:00:00.000Z'),
      step(completedNode, 'failed', result('failed', 'new failure'), '2026-07-18T10:02:00.000Z'),
      step(failedNode, 'interrupted', null, '2026-07-18T10:03:00.000Z')
    ]

    const resume = buildResumeState(steps, [], failedNode)

    expect(resume.completed.has(completedNode)).toBe(false)
    expect(resume.results.has(completedNode)).toBe(false)
  })
})

function step(nodeId: string, status: StepRunRecord['status'], value: StepResult | null, updatedAt: string): StepRunRecord {
  return {
    id: crypto.randomUUID(), runId, nodeId, attempt: 0, status, result: value,
    createdAt: updatedAt, updatedAt
  }
}

function result(status: StepResult['status'], finalText: string): StepResult {
  return {
    status, exitCode: status === 'completed' ? 0 : 1, finalText,
    changedFiles: [], diffSummary: '', artifacts: [], previewUrls: [], logPath: 'run.log',
    startedAt: '2026-07-18T10:00:00.000Z', finishedAt: '2026-07-18T10:01:00.000Z'
  }
}
