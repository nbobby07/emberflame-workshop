import { LayoutTemplate, Sparkles, X } from 'lucide-react'
import { WORKFLOW_TEMPLATES, type WorkflowTemplateId } from '../workflow-templates'

export function TemplatePicker({ onClose, onApply }: { onClose: () => void; onApply: (id: WorkflowTemplateId) => void }): React.JSX.Element {
  return <aside className="template-picker">
    <header><div><span className="eyebrow">WORKFLOW TEMPLATES</span><strong>Start with a proven agent layout</strong></div><button onClick={onClose}><X size={17} /></button></header>
    <p>Applying a template replaces the current canvas. Your repository files are not changed until you run it.</p>
    <div>{WORKFLOW_TEMPLATES.map((template) => <button className="template-card" key={template.id} onClick={() => onApply(template.id)}><span><LayoutTemplate size={17} /></span><div><strong>{template.name}</strong><p>{template.description}</p><small><Sparkles size={11} /> {template.agents} agent{template.agents === 1 ? '' : 's'}</small></div></button>)}</div>
  </aside>
}
