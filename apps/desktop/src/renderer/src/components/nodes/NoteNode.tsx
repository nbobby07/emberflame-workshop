import { useState } from 'react'
import type { Node, NodeProps } from '@xyflow/react'
import ReactMarkdown from 'react-markdown'
import { Eye, Pencil } from 'lucide-react'
import type { CanvasNodeRecord } from '@workshop/shared'
import { NodeFrame } from '../NodeFrame'
import { useAppStore } from '../../store'

type NoteRecord = Extract<CanvasNodeRecord, { kind: 'note' }>
type NoteFlowNode = Node<{ record: NoteRecord }, 'note'>

export function NoteNode({ data, selected }: NodeProps<NoteFlowNode>): React.JSX.Element {
  const { record } = data
  const patchNode = useAppStore((state) => state.patchNode)
  const [preview, setPreview] = useState(false)
  return <NodeFrame title={record.title} kind="note" selected={selected} summary={<div className="generic-semantic-summary"><strong>{record.config.markdown.split(/\s+/).filter(Boolean).length} words</strong><span>{record.config.markdown.replace(/^#+\s*/m, '').trim().slice(0, 120) || 'Empty note'}</span></div>}>
    <div className="node-toolbar note-toolbar">
      <span>Markdown context</span>
      <button onClick={() => setPreview(!preview)}>{preview ? <Pencil size={14} /> : <Eye size={14} />}{preview ? 'Edit' : 'Preview'}</button>
    </div>
    {preview
      ? <div className="markdown-preview"><ReactMarkdown>{record.config.markdown}</ReactMarkdown></div>
      : <textarea className="note-editor" value={record.config.markdown} onChange={(event) => patchNode(record.id, { config: { markdown: event.target.value } } as Partial<CanvasNodeRecord>)} />}
  </NodeFrame>
}
