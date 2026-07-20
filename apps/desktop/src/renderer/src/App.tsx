import { useEffect } from 'react'
import { FolderOpen, LoaderCircle, Sparkles } from 'lucide-react'
import { useAppStore } from './store'
import { WorkspaceCanvas } from './components/WorkspaceCanvas'

export function App(): React.JSX.Element {
  const { workspace, recents, busy, error, initialize, chooseWorkspace, openWorkspace, clearError } = useAppStore()
  useEffect(() => { void initialize() }, [initialize])

  if (workspace) return <WorkspaceCanvas />
  return (
    <main className="welcome-shell">
      <div className="brand-mark"><Sparkles size={22} /></div>
      <section className="welcome-card">
        <span className="eyebrow">LOCAL SPATIAL WORKSHOP</span>
        <h1>Build with the whole project in view.</h1>
        <p>Arrange coding agents, live previews, project files, and working notes on one persistent canvas.</p>
        <button className="primary-button" onClick={() => void chooseWorkspace()} disabled={busy}>
          {busy ? <LoaderCircle className="spin" size={17} /> : <FolderOpen size={17} />} Open a Git repository
        </button>
        {recents.length > 0 && <div className="recent-list">
          <span className="eyebrow">RECENT WORKSPACES</span>
          {recents.map((item) => <button key={item.id} className="recent-item" onClick={() => void openWorkspace(item.id)}>
            <strong>{item.name}</strong><span>{item.projectRoot}</span>
          </button>)}
        </div>}
      </section>
      {error && <ErrorToast message={error} onClose={clearError} />}
    </main>
  )
}

export function ErrorToast({ message, onClose }: { message: string; onClose: () => void }): React.JSX.Element {
  return <div className="error-toast"><span>{message}</span><button onClick={onClose}>Dismiss</button></div>
}
