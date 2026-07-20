import type { CanvasEdgeRecord, CanvasNodeRecord, WorkspaceRecord } from '@workshop/shared'

export type WorkflowTemplateId = 'saas' | 'bug-fix' | 'feature' | 'landing-page' | 'statusnest'
export type WorkflowTemplate = { id: WorkflowTemplateId; name: string; description: string; agents: number }

export const WORKFLOW_TEMPLATES: WorkflowTemplate[] = [
  { id: 'statusnest', name: 'StatusNest parallel lab', description: 'Three parallel planners, a join, one builder, two parallel reviewers, a second join, remediation, and approval.', agents: 7 },
  { id: 'saas', name: 'Full-stack SaaS', description: 'Foundation → product UI → QA → approval, with files, brief, and preview.', agents: 3 },
  { id: 'bug-fix', name: 'Bug fix', description: 'Parallel investigation and test analysis join before one implementation agent.', agents: 3 },
  { id: 'feature', name: 'Product feature', description: 'Plan the change, build it, review it, then request approval.', agents: 3 },
  { id: 'landing-page', name: 'Landing page', description: 'Build the experience, audit accessibility, preview, and approve.', agents: 2 }
]

export function createWorkflowTemplate(id: WorkflowTemplateId): Pick<WorkspaceRecord, 'nodes' | 'edges' | 'viewport'> {
  if (id === 'statusnest') return statusNestTemplate()
  if (id === 'bug-fix') return bugFixTemplate()
  if (id === 'feature') return featureTemplate()
  if (id === 'landing-page') return landingTemplate()
  return saasTemplate()
}

function statusNestTemplate(): Pick<WorkspaceRecord, 'nodes' | 'edges' | 'viewport'> {
  const files = fileNode(40, 110, ['BUILD_BRIEF.md', 'WORKFLOW.md', 'README.md'])
  const brief = noteNode(40, 540, '# StatusNest\n\nBuild the local-first incident-status SaaS defined in `BUILD_BRIEF.md`. Follow the scope and acceptance checks exactly; real email, billing, SSO, WebSockets, and deployment are non-goals.')
  const requirements = agentNode('Terra Light — Requirements', 390, 30, 'Translate BUILD_BRIEF.md into a compact acceptance matrix. Identify roles, workflows, state transitions, edge cases, and non-goals. Inspect the repository but do not modify files. End with a prioritized builder checklist.', 'read-only', false, 'gpt-5.6-terra', 'low')
  const data = agentNode('Terra Light — Data & API', 390, 390, 'Design the minimal Prisma/SQLite schema and server contract for BUILD_BRIEF.md. Cover indexes, cascades, authorization, status calculation, notification outbox, seed data, and focused tests. Do not modify files.', 'read-only', false, 'gpt-5.6-terra', 'low')
  const ux = agentNode('Terra Light — UX & routes', 390, 750, 'Design the route map, navigation, page hierarchy, reusable UI patterns, responsive behavior, accessibility, and loading/empty/error/permission states. Keep the plan concrete. Do not modify files.', 'read-only', false, 'gpt-5.6-terra', 'low')
  const planJoin = joinNode(850, 390, 'Join planning reports')
  const builder = agentNode('Luna Medium — Main builder', 1130, 300, 'Implement StatusNest from BUILD_BRIEF.md and the three planning reports. Scaffold the requested stack, database, seed flow, auth, permissions, real local data screens, and focused tests. Use the detected package manager. Verify lint, types, tests, and production build; fix failures.', 'workspace-write', true, 'gpt-5.6-luna', 'medium')
  const functional = agentNode('Terra Light — Functional QA', 1600, 80, 'Review the completed implementation against every acceptance check and primary journey. Run focused checks and report only reproducible functional, authorization, and state-transition defects with file references. Do not modify files.', 'read-only', false, 'gpt-5.6-terra', 'low')
  const security = agentNode('Terra Light — UX & security', 1600, 550, 'Audit responsiveness, keyboard access, semantics, validation, workspace isolation, secret handling, and unsafe public mutations. Report only concrete findings with severity and file references. Do not modify files.', 'read-only', false, 'gpt-5.6-terra', 'low')
  const reviewJoin = joinNode(2050, 360, 'Join review reports')
  const remediation = agentNode('Luna Medium — Remediation', 2320, 280, 'Fix confirmed findings from both review reports without redesigning working areas or adding out-of-scope features. Add critical regression tests, rerun lint, typecheck, tests, and production build, then return a concise SHIP or NO-SHIP report.', 'workspace-write', true, 'gpt-5.6-luna', 'medium')
  const approval = approvalNode(2790, 360, 'Review the final StatusNest diff and SHIP report before publishing')
  const preview = previewNode(1210, 760)
  return { ...template([files, brief, requirements, data, ux, planJoin, builder, functional, security, reviewJoin, remediation, approval, preview], [
    context(brief, requirements), context(files, requirements), context(brief, data), context(files, data), context(brief, ux), context(files, ux),
    control(requirements, planJoin), control(data, planJoin), control(ux, planJoin),
    control(planJoin, builder), context(requirements, builder), context(data, builder), context(ux, builder), context(brief, builder), context(files, builder),
    control(builder, functional), context(builder, functional), control(builder, security), context(builder, security),
    control(functional, reviewJoin), control(security, reviewJoin),
    control(reviewJoin, remediation), context(functional, remediation), context(security, remediation), context(builder, remediation), context(brief, remediation),
    control(remediation, approval), context(remediation, approval)
  ]), viewport: { x: 30, y: 65, zoom: 0.52 } }
}

function saasTemplate(): Pick<WorkspaceRecord, 'nodes' | 'edges' | 'viewport'> {
  const files = fileNode(40, 90)
  const brief = noteNode(40, 540, '# SaaS build brief\n\nDescribe the product, users, required flows, data model, visual direction, constraints, and acceptance checks.')
  const foundation = agentNode('Foundation & backend', 390, 70, 'Build the application foundation and backend from the attached brief. Implement the data model, migrations, authentication, authorization, server APIs, seed data, and tests. Verify lint, types, tests, and build.', 'workspace-write')
  const product = agentNode('Product experience', 850, 70, 'Using the completed foundation, build the complete user experience from the brief. Connect real backend flows, add responsive loading/empty/error/permission states, and verify the application.', 'workspace-write')
  const qa = agentNode('Integration & QA', 1310, 70, 'Perform final integration, accessibility, security, and responsive QA. Fix confirmed issues, add critical missing tests, and finish with a concise SHIP or NO-SHIP report.', 'workspace-write')
  const approval = approvalNode(1330, 500, 'Review the complete diff and verification results before publishing')
  const preview = previewNode(760, 540)
  return template([files, brief, foundation, product, qa, approval, preview], [
    context(brief, foundation), context(files, foundation), control(foundation, product), context(foundation, product), context(brief, product),
    control(product, qa), context(product, qa), context(brief, qa), control(qa, approval), context(qa, approval)
  ])
}

function bugFixTemplate(): Pick<WorkspaceRecord, 'nodes' | 'edges' | 'viewport'> {
  const files = fileNode(40, 100)
  const brief = noteNode(40, 520, '# Bug report\n\nReproduction steps, expected behavior, actual behavior, constraints, and acceptance checks.')
  const investigate = agentNode('Investigate', 390, 60, 'Reproduce and isolate the bug. Do not modify files. Return a concise root-cause report with the relevant files and a proposed fix.', 'read-only', false)
  const tests = agentNode('Test analysis', 390, 420, 'Inspect existing tests and design the smallest regression coverage for this bug. Do not modify files. Return exact test cases and risk areas.', 'read-only', false)
  const join = joinNode(820, 280, 'Root cause + tests')
  const fix = agentNode('Implement & verify', 1100, 170, 'Use the investigation and test plan to implement the smallest correct fix. Add regression tests and run the relevant verification suite.', 'workspace-write')
  const approval = approvalNode(1530, 230, 'Review the bug fix and regression coverage')
  return template([files, brief, investigate, tests, join, fix, approval], [
    context(brief, investigate), context(files, investigate), context(brief, tests), context(files, tests),
    control(investigate, join), context(investigate, join), control(tests, join), context(tests, join),
    control(join, fix), context(investigate, fix), context(tests, fix), context(brief, fix), control(fix, approval), context(fix, approval)
  ])
}

function featureTemplate(): Pick<WorkspaceRecord, 'nodes' | 'edges' | 'viewport'> {
  const files = fileNode(40, 100)
  const brief = noteNode(40, 520, '# Feature brief\n\nOutcome, user story, constraints, edge cases, and acceptance checks.')
  const plan = agentNode('Plan feature', 390, 80, 'Inspect the codebase and produce a concise implementation plan. Do not modify files. Identify contracts, risks, tests, and exact files likely to change.', 'read-only', false)
  const build = agentNode('Build feature', 850, 80, 'Implement the approved feature plan using existing project conventions. Add tests and run focused verification.', 'workspace-write')
  const review = agentNode('Review & harden', 1310, 80, 'Review the implementation for correctness, regressions, security, accessibility, and maintainability. Fix confirmed issues and run the full relevant checks.', 'workspace-write')
  const approval = approvalNode(1350, 500, 'Review the feature diff before publishing')
  const preview = previewNode(760, 520)
  return template([files, brief, plan, build, review, approval, preview], [
    context(files, plan), context(brief, plan), control(plan, build), context(plan, build), context(brief, build),
    control(build, review), context(build, review), context(brief, review), control(review, approval), context(review, approval)
  ])
}

function landingTemplate(): Pick<WorkspaceRecord, 'nodes' | 'edges' | 'viewport'> {
  const files = fileNode(40, 100)
  const brief = noteNode(40, 520, '# Landing-page brief\n\nAudience, offer, sections, visual direction, content, responsive behavior, and conversion goal.')
  const build = agentNode('Design & build', 430, 90, 'Design and implement the landing page from the brief using the project’s existing stack and visual language. Make it responsive and production-ready.', 'workspace-write')
  const audit = agentNode('Accessibility & polish', 920, 90, 'Audit the completed page for accessibility, responsive behavior, performance, and visual consistency. Fix confirmed issues and verify the build.', 'workspace-write')
  const preview = previewNode(620, 520)
  const approval = approvalNode(1370, 180, 'Approve the final landing page and preview')
  return template([files, brief, build, audit, preview, approval], [
    context(files, build), context(brief, build), control(build, audit), context(build, audit), context(brief, audit), control(audit, approval), context(audit, approval)
  ])
}

function template(nodes: CanvasNodeRecord[], edges: CanvasEdgeRecord[]): Pick<WorkspaceRecord, 'nodes' | 'edges' | 'viewport'> {
  return { nodes, edges: edges.map((edge, order) => ({ ...edge, order })), viewport: { x: 45, y: 45, zoom: 0.72 } }
}

function agentNode(title: string, x: number, y: number, promptTemplate: string, permissionProfile: 'read-only' | 'workspace-write', mutatesWorkspace = true, model?: string, reasoningEffort?: string): Extract<CanvasNodeRecord, { kind: 'agent' }> {
  return { id: crypto.randomUUID(), kind: 'agent', title, position: { x, y }, size: { width: 390, height: 330 }, zIndex: 2, config: { preset: 'codex', command: 'codex', promptTemplate, permissionProfile, retries: 0, mutatesWorkspace, ...(model ? { model } : {}), ...(reasoningEffort ? { reasoningEffort } : {}) } }
}
function fileNode(x: number, y: number, selectedPaths: string[] = []): Extract<CanvasNodeRecord, { kind: 'files' }> { return { id: crypto.randomUUID(), kind: 'files', title: 'Project files', position: { x, y }, size: { width: 300, height: 380 }, zIndex: 1, config: { selectedPaths } } }
function noteNode(x: number, y: number, markdown: string): Extract<CanvasNodeRecord, { kind: 'note' }> { return { id: crypto.randomUUID(), kind: 'note', title: 'Build brief', position: { x, y }, size: { width: 340, height: 330 }, zIndex: 1, config: { markdown } } }
function previewNode(x: number, y: number): Extract<CanvasNodeRecord, { kind: 'preview' }> { return { id: crypto.randomUUID(), kind: 'preview', title: 'Live preview', position: { x, y }, size: { width: 620, height: 400 }, zIndex: 1, config: { command: 'npm run dev', url: '', port: null } } }
function approvalNode(x: number, y: number, reason: string): Extract<CanvasNodeRecord, { kind: 'approval' }> { return { id: crypto.randomUUID(), kind: 'approval', title: 'Publish approval', position: { x, y }, size: { width: 260, height: 140 }, zIndex: 2, config: { reason } } }
function joinNode(x: number, y: number, label: string): Extract<CanvasNodeRecord, { kind: 'join' }> { return { id: crypto.randomUUID(), kind: 'join', title: 'Join branches', position: { x, y }, size: { width: 230, height: 130 }, zIndex: 2, config: { label } } }
function control(source: CanvasNodeRecord, target: CanvasNodeRecord): CanvasEdgeRecord { return { id: crypto.randomUUID(), source: source.id, sourcePort: 'control-out', target: target.id, targetPort: 'control-in', kind: 'control', label: 'then', order: 0 } }
function context(source: CanvasNodeRecord, target: CanvasNodeRecord): CanvasEdgeRecord { return { id: crypto.randomUUID(), source: source.id, sourcePort: 'context-out', target: target.id, targetPort: 'context-in', kind: 'context', label: 'context', order: 0 } }
