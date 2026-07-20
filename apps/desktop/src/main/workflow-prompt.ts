import type { CanvasNodeRecord, StepResult, WorkspaceRecord } from '@workshop/shared'

type AgentNode = Extract<CanvasNodeRecord, { kind: 'agent' }>

export function buildWorkflowPrompt(workspace: WorkspaceRecord, node: AgentNode, results: Map<string, StepResult>): string {
  const context: string[] = []
  const incoming = workspace.edges
    .filter((edge) => edge.target === node.id && edge.kind === 'context')
    .sort((left, right) => left.order - right.order)

  for (const edge of incoming) {
    const source = workspace.nodes.find((candidate) => candidate.id === edge.source)
    if (!source) continue
    if (source.kind === 'note') context.push(`NOTE — ${source.title}\n${bounded(source.config.markdown, 8_000)}`)
    if (source.kind === 'files') {
      const paths = source.config.selectedPaths.slice(0, 100)
      context.push(`SELECTED FILES — ${source.title}\n${paths.length ? paths.join('\n') : '(No individual paths selected; inspect the worktree as needed.)'}`)
    }
    if (source.kind === 'preview' && source.config.url) context.push(`PREVIEW URL\n${source.config.url}`)
    const result = results.get(source.id)
    if (result) context.push(resultEnvelope(source.title, result))
  }

  const runtime = [
    'WORKFLOW RUNTIME GUIDANCE',
    '- Work only inside the current isolated Git worktree.',
    '- Detect the lockfile and use its matching package manager (pnpm-lock.yaml → pnpm, yarn.lock → yarn, otherwise npm).',
    '- Reuse installed dependencies. Do not reinstall them unless package metadata changed.',
    '- Dependency installs can exceed two minutes on Windows; use a longer timeout or wait/poll instead of treating the first timeout as final failure.',
    '- End with a concise summary of changes, verification results, and remaining manual steps. Do not repeat raw command logs.'
  ].join('\n')

  return [bounded(node.config.promptTemplate || `Complete the step named "${node.title}".`, 10_000), ...context, runtime].join('\n\n---\n\n')
}

function resultEnvelope(title: string, result: StepResult): string {
  return [
    `UPSTREAM RESULT — ${title}`,
    `Status: ${result.status}${result.exitCode === null ? '' : ` (exit ${result.exitCode})`}`,
    `Summary:\n${bounded(result.finalText, 4_000)}`,
    `Changed files:\n${result.changedFiles.slice(0, 100).join('\n') || '(none)'}`,
    `Diff summary:\n${bounded(result.diffSummary, 2_000) || '(none)'}`,
    result.artifacts.length ? `Artifacts:\n${result.artifacts.slice(0, 50).join('\n')}` : '',
    result.previewUrls.length ? `Preview URLs:\n${result.previewUrls.slice(0, 10).join('\n')}` : ''
  ].filter(Boolean).join('\n')
}

function bounded(value: string, limit: number): string {
  const text = value.trim()
  return text.length <= limit ? text : `${text.slice(0, limit)}\n[…truncated by Workshop…]`
}
