import { useEffect, useState } from 'react'
import { Check, Copy } from 'lucide-react'
import { useUIStore } from '@/stores/uiStore'
import { isDarkTheme } from '@/theme/themes'

import type { HighlighterCore } from 'shiki/core'

let highlighterPromise: Promise<HighlighterCore> | null = null

async function getHighlighter() {
  if (!highlighterPromise) {
    highlighterPromise = Promise.all([
      import('shiki/core'),
      import('shiki/engine/javascript'),
    ]).then(([{ createHighlighterCore }, { createJavaScriptRegexEngine }]) =>
      createHighlighterCore({
        engine: createJavaScriptRegexEngine(),
        themes: [
          import('shiki/themes/github-light.mjs'),
          import('shiki/themes/github-dark.mjs'),
        ],
        langs: [
          import('shiki/langs/typescript.mjs'),
          import('shiki/langs/tsx.mjs'),
          import('shiki/langs/javascript.mjs'),
          import('shiki/langs/jsx.mjs'),
          import('shiki/langs/python.mjs'),
          import('shiki/langs/bash.mjs'),
          import('shiki/langs/json.mjs'),
          import('shiki/langs/toml.mjs'),
          import('shiki/langs/yaml.mjs'),
          import('shiki/langs/markdown.mjs'),
          import('shiki/langs/css.mjs'),
          import('shiki/langs/html.mjs'),
          import('shiki/langs/rust.mjs'),
          import('shiki/langs/go.mjs'),
          import('shiki/langs/sql.mjs'),
          import('shiki/langs/diff.mjs'),
        ],
      }),
    )
  }
  return highlighterPromise
}

interface CodeViewerProps {
  code: string
  language?: string
  filename?: string
  showHeader?: boolean
  maxHeight?: string
}

export function CodeViewer({
  code,
  language = 'text',
  filename,
  showHeader = true,
  maxHeight,
}: CodeViewerProps) {
  const resolvedTheme = useUIStore(s => s.resolvedTheme)
  const dark = isDarkTheme(resolvedTheme)
  const [html, setHtml] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    let cancelled = false
    const lang = language.toLowerCase()
    if (!lang || lang === 'text' || lang === 'plaintext') {
      setHtml(null)
      return
    }
    void getHighlighter()
      .then(highlighter => {
        if (cancelled) return
        const loaded = highlighter.getLoadedLanguages()
        const effectiveLang = loaded.includes(lang) ? lang : 'text'
        if (effectiveLang === 'text') {
          setHtml(null)
          return
        }
        const rendered = highlighter.codeToHtml(code, {
          lang: effectiveLang,
          theme: dark ? 'github-dark' : 'github-light',
        })
        setHtml(rendered)
      })
      .catch(() => {
        if (!cancelled) setHtml(null)
      })
    return () => {
      cancelled = true
    }
  }, [code, language, dark])

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1500)
    } catch {
      // ignore clipboard errors
    }
  }

  return (
    <div className="my-2 overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-code)]">
      {showHeader && (
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-3 py-1.5 text-[11px] text-[var(--text-tertiary)]">
          <span className="font-mono">{filename || language || 'code'}</span>
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-[var(--text-secondary)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
          >
            {copied ? <Check size={12} className="text-[var(--status-green)]" /> : <Copy size={12} />}
            <span>{copied ? '已复制' : '复制'}</span>
          </button>
        </div>
      )}
      <div className="shiki-container overflow-x-auto" style={maxHeight ? { maxHeight } : undefined}>
        {html ? (
          <div dangerouslySetInnerHTML={{ __html: html }} />
        ) : (
          <pre className="m-0 overflow-x-auto px-3.5 py-3 font-mono text-[12.5px] leading-[1.55] text-[var(--text-primary)]">
            <code>{code}</code>
          </pre>
        )}
      </div>
    </div>
  )
}
