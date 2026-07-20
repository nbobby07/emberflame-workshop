import { describe, expect, it } from 'vitest'
import { validateWorkflowGraph } from '@workshop/shared'
import { createWorkflowTemplate, WORKFLOW_TEMPLATES } from './workflow-templates'

describe('workflow templates', () => {
  it('builds valid acyclic typed graphs', () => {
    for (const template of WORKFLOW_TEMPLATES) {
      const graph = createWorkflowTemplate(template.id)
      expect(validateWorkflowGraph(graph.nodes, graph.edges), template.name).toMatchObject({ valid: true })
      expect(graph.nodes.filter((node) => node.kind === 'agent')).toHaveLength(template.agents)
      expect(graph.edges.some((edge) => edge.kind === 'context')).toBe(true)
      expect(graph.edges.some((edge) => edge.kind === 'control')).toBe(true)
    }
  })
})
