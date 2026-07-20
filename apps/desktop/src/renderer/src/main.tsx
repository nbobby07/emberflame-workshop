import React from 'react'
import ReactDOM from 'react-dom/client'
import '@xyflow/react/dist/style.css'
import '@xterm/xterm/css/xterm.css'
import './styles.css'
import { App } from './App'

window.addEventListener('error', (event) => {
  if (event.message === 'ResizeObserver loop completed with undelivered notifications.' || event.message === 'ResizeObserver loop limit exceeded') {
    event.stopImmediatePropagation()
  }
}, true)

class RendererErrorBoundary extends React.Component<React.PropsWithChildren, { error: Error | null; componentStack: string }> {
  state = { error: null as Error | null, componentStack: '' }

  static getDerivedStateFromError(error: Error): { error: Error } { return { error } }
  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('Workshop renderer crashed', error, info.componentStack)
    this.setState({ componentStack: info.componentStack ?? '' })
  }

  render(): React.ReactNode {
    if (!this.state.error) return this.props.children
    return <main className="fatal-error-shell">
      <section><span>WORKSHOP RECOVERY</span><h1>The interface hit an unexpected error.</h1><p>{this.state.error.message}</p>
        {this.state.componentStack && <details open><summary>Component trace</summary><pre>{this.state.componentStack}</pre></details>}
        <button onClick={() => window.location.reload()}>Reload workspace</button>
      </section>
    </main>
  }
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode><RendererErrorBoundary><App /></RendererErrorBoundary></React.StrictMode>
)
