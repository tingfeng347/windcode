import { Component, type ErrorInfo, type ReactNode } from 'react'

interface ErrorBoundaryProps {
  children: ReactNode
}

interface ErrorBoundaryState {
  error: Error | null
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Windcode UI crashed:', error, info)
  }

  render() {
    if (this.state.error) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-[var(--surface-canvas)] p-6 text-[var(--text-primary)]">
          <div className="w-full max-w-md rounded-2xl border border-[var(--border-strong)] bg-[var(--surface-elevated)] p-6 shadow-[var(--shadow-lg)]">
            <h1 className="text-base font-semibold">界面渲染出现异常</h1>
            <p className="mt-2 break-words rounded-lg bg-[var(--surface-subtle)] p-3 font-mono text-xs text-[var(--status-red)]">
              {this.state.error.message || '未知错误'}
            </p>
            <div className="mt-4 flex justify-end">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="rounded-lg bg-[var(--accent)] px-3.5 py-1.5 text-xs font-medium text-[var(--on-accent)] hover:bg-[var(--accent-hover)]"
              >
                重新加载
              </button>
            </div>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}
