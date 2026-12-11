import { useState, type FormEvent } from 'react'
import { KeyRound, ShieldCheck } from 'lucide-react'
import { api, jsonBody, setAuthToken } from '@/api/client'
import { WindcodeLogo } from '@/components/common/WindcodeLogo'

interface RemoteLoginGateProps {
  initialPairCode?: string
  onAuthenticated: () => void
}

export function RemoteLoginGate({ initialPairCode = '', onAuthenticated }: RemoteLoginGateProps) {
  const [mode, setMode] = useState<'pair' | 'token'>(initialPairCode ? 'pair' : 'pair')
  const [code, setCode] = useState(initialPairCode)
  const [token, setToken] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    setBusy(true)
    try {
      if (mode === 'pair') {
        const res = await api<{ token: string }>(
          '/api/v1/auth/pair/redeem',
          jsonBody('POST', { code: code.trim(), client_name: 'remote-browser' }),
        )
        setAuthToken(res.token)
      } else {
        setAuthToken(token.trim())
        await api('/api/v1/workspaces')
      }
      onAuthenticated()
    } catch (err) {
      setAuthToken(null)
      setError(err instanceof Error ? err.message : '认证失败，请检查配对码或令牌')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex h-full w-full items-center justify-center bg-[var(--surface-canvas)] p-6">
      <div className="w-full max-w-md rounded-2xl border border-[var(--border-strong)] bg-[var(--surface-elevated)] p-6 shadow-[var(--shadow-lg)]">
        <div className="mb-5 flex items-center gap-3">
          <WindcodeLogo className="h-9 w-9 shrink-0" />
          <div>
            <h1 className="text-base font-semibold text-[var(--text-primary)]">连接到 Windcode</h1>
            <p className="text-xs text-[var(--text-secondary)]">
              当前处于远程访问模式，请输入配对码或访问令牌
            </p>
          </div>
        </div>

        <div className="mb-4 flex rounded-lg bg-[var(--surface-subtle)] p-1 text-xs">
          <button
            type="button"
            onClick={() => setMode('pair')}
            className={`flex-1 rounded-md py-1.5 font-medium transition-colors ${
              mode === 'pair'
                ? 'bg-[var(--surface-elevated)] text-[var(--text-primary)] shadow-sm'
                : 'text-[var(--text-secondary)]'
            }`}
          >
            一次性配对码
          </button>
          <button
            type="button"
            onClick={() => setMode('token')}
            className={`flex-1 rounded-md py-1.5 font-medium transition-colors ${
              mode === 'token'
                ? 'bg-[var(--surface-elevated)] text-[var(--text-primary)] shadow-sm'
                : 'text-[var(--text-secondary)]'
            }`}
          >
            Bearer 令牌
          </button>
        </div>

        <form onSubmit={e => void handleSubmit(e)} className="space-y-3">
          {mode === 'pair' ? (
            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                6 位配对码
              </label>
              <div className="flex items-center gap-2 rounded-xl border border-[var(--border-strong)] bg-[var(--surface-canvas)] px-3 py-2">
                <ShieldCheck size={16} className="text-[var(--accent)]" />
                <input
                  value={code}
                  onChange={e => setCode(e.target.value.toUpperCase())}
                  placeholder="例如 A7K9P2"
                  className="w-full bg-transparent font-mono text-sm tracking-widest text-[var(--text-primary)] outline-none"
                  required
                />
              </div>
            </div>
          ) : (
            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                访问令牌
              </label>
              <div className="flex items-center gap-2 rounded-xl border border-[var(--border-strong)] bg-[var(--surface-canvas)] px-3 py-2">
                <KeyRound size={16} className="text-[var(--accent)]" />
                <input
                  type="password"
                  value={token}
                  onChange={e => setToken(e.target.value)}
                  placeholder="wc_..."
                  className="w-full bg-transparent font-mono text-sm text-[var(--text-primary)] outline-none"
                  required
                />
              </div>
            </div>
          )}

          {error && (
            <p className="rounded-lg bg-[var(--status-red-soft)] px-3 py-2 text-xs text-[var(--status-red)]">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-xl bg-[var(--accent)] py-2.5 text-sm font-medium text-[var(--on-accent)] transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            {busy ? '验证中...' : '连接工作台'}
          </button>
        </form>
      </div>
    </div>
  )
}
