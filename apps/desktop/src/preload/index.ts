import { contextBridge, ipcRenderer } from 'electron'
import type { ApprovalRequest, CanvasEdgeRecord, CanvasNodeRecord, SaveWorkspaceInput, TerminalOutput, TerminalStart, WorkflowEvent, WorkshopApi } from '@workshop/shared'

const api: WorkshopApi = {
  workspace: {
    chooseProject: () => ipcRenderer.invoke('workspace:chooseProject'),
    create: (projectRoot) => ipcRenderer.invoke('workspace:create', projectRoot),
    list: () => ipcRenderer.invoke('workspace:list'),
    load: (id) => ipcRenderer.invoke('workspace:load', id),
    save: (workspace: SaveWorkspaceInput) => ipcRenderer.invoke('workspace:save', workspace)
  },
  terminal: {
    detectPresets: () => ipcRenderer.invoke('terminal:detectPresets'),
    detectModels: (preset) => ipcRenderer.invoke('terminal:detectModels', preset),
    start: (input: TerminalStart) => ipcRenderer.invoke('terminal:start', input),
    write: (nodeId, data) => ipcRenderer.invoke('terminal:write', nodeId, data),
    resize: (nodeId, cols, rows) => ipcRenderer.invoke('terminal:resize', nodeId, cols, rows),
    stop: (nodeId) => ipcRenderer.invoke('terminal:stop', nodeId),
    onOutput: (callback: (event: TerminalOutput) => void) => subscribe('terminal:output', callback),
    onExit: (callback) => subscribe('terminal:exit', callback)
  },
  preview: {
    detectScripts: (target) => ipcRenderer.invoke('preview:detectScripts', target),
    start: (input) => ipcRenderer.invoke('preview:start', input),
    stop: (nodeId) => ipcRenderer.invoke('preview:stop', nodeId),
    reload: (nodeId) => ipcRenderer.invoke('preview:reload', nodeId),
    onState: (callback) => subscribe('preview:state', callback)
  },
  files: {
    list: (target, relativePath) => ipcRenderer.invoke('files:list', target, relativePath),
    reveal: (target, relativePath) => ipcRenderer.invoke('files:reveal', target, relativePath)
  },
  workflow: {
    validate: (nodes: CanvasNodeRecord[], edges: CanvasEdgeRecord[]) => ipcRenderer.invoke('workflow:validate', nodes, edges),
    preflight: (workspaceId) => ipcRenderer.invoke('workflow:preflight', workspaceId),
    start: (workspaceId, allowDirty) => ipcRenderer.invoke('workflow:start', workspaceId, allowDirty),
    cancel: (runId) => ipcRenderer.invoke('workflow:cancel', runId),
    retry: (runId, nodeId) => ipcRenderer.invoke('workflow:retry', runId, nodeId),
    resolveApproval: (requestId, approved) => ipcRenderer.invoke('workflow:resolveApproval', requestId, approved),
    listApprovals: (runId) => ipcRenderer.invoke('workflow:listApprovals', runId) as Promise<ApprovalRequest[]>,
    listRuns: (workspaceId) => ipcRenderer.invoke('workflow:listRuns', workspaceId),
    listStepRuns: (runId) => ipcRenderer.invoke('workflow:listStepRuns', runId),
    openRunTerminal: (runId) => ipcRenderer.invoke('workflow:openRunTerminal', runId),
    onEvent: (callback: (event: WorkflowEvent) => void) => subscribe('workflow:event', callback)
  },
  git: {
    status: (projectRoot) => ipcRenderer.invoke('git:status', projectRoot),
    runChangedFiles: (runId) => ipcRenderer.invoke('git:runChangedFiles', runId),
    diff: (runId) => ipcRenderer.invoke('git:diff', runId),
    commit: (runId, message, files) => ipcRenderer.invoke('git:commit', runId, message, files),
    applyLocally: (runId) => ipcRenderer.invoke('git:applyLocally', runId),
    pushAndCreateDraftPr: (runId, title, body) => ipcRenderer.invoke('git:pushAndCreateDraftPr', runId, title, body)
  }
}

function subscribe<T>(channel: string, callback: (event: T) => void): () => void {
  const listener = (_event: Electron.IpcRendererEvent, payload: T) => callback(payload)
  ipcRenderer.on(channel, listener)
  return () => ipcRenderer.removeListener(channel, listener)
}

contextBridge.exposeInMainWorld('workshop', api)
