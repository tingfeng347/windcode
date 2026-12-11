import { useEffect, useId, useMemo, useState, type MouseEvent } from 'react'
import DOMPurify from 'dompurify'
import { marked } from 'marked'
import 'katex/dist/katex.min.css'
import { CodeViewer } from './CodeViewer'
import { useUIStore } from '@/stores/uiStore'
import { isDarkTheme } from '@/theme/themes'

type Segment =
  | { kind: 'prose'; text: string }
  | { kind: 'code'; lang: string; code: string }
  | { kind: 'mermaid'; code: string }

const FILE_REF_RE =
  /^([a-zA-Z0-9._-]+(?:\/[a-zA-Z0-9._-]+)+|[a-zA-Z0-9._-]+\.(?:tsx?|jsx?|py|css|json|toml|ya?ml|md|sh|rs|go|sql|html))(?::(\d+)(?:-(\d+))?)?$/

export function parseFileChipRef(raw: string): { path: string; line?: number; label: string } | null {
  const trimmed = raw.trim()
  if (!trimmed || trimmed.includes('://') || trimmed.startsWith('/api/')) return null
  const match = FILE_REF_RE.exec(trimmed)
  if (!match) return null
  const path = match[1]
  const line = match[2] ? Number(match[2]) : undefined
  return { path, line, label: trimmed }
}

function escapeHtmlAttr(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&quot;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
}

function decorateFileChips(html: string, enabled: boolean): string {
  if (!enabled) return html
  return html.replace(/<code>([^<]+)<\/code>/g, (full, inner: string) => {
    const parsed = parseFileChipRef(inner)
    if (!parsed) return full
    const lineAttr = parsed.line !== undefined ? ` data-file-line="${parsed.line}"` : ''
    return `<button type="button" class="wc-file-chip" data-file-path="${escapeHtmlAttr(parsed.path)}"${lineAttr}><span class="wc-file-chip-icon">&lt;/&gt;</span><span>${inner}</span></button>`
  })
}

function splitFencedBlocks(markdown: string): Segment[] {
  const segments: Segment[] = []
  const regex = /```([a-zA-Z0-9_+-]*)\n([\s\S]*?)```/g
  let lastIndex = 0
  let match: RegExpExecArray | null
  while ((match = regex.exec(markdown)) !== null) {
    if (match.index > lastIndex) {
      segments.push({ kind: 'prose', text: markdown.slice(lastIndex, match.index) })
    }
    const lang = (match[1] || 'text').trim()
    const code = match[2].replace(/\n$/, '')
    if (lang.toLowerCase() === 'mermaid') {
      segments.push({ kind: 'mermaid', code })
    } else {
      segments.push({ kind: 'code', lang, code })
    }
    lastIndex = match.index + match[0].length
  }
  if (lastIndex < markdown.length) {
    segments.push({ kind: 'prose', text: markdown.slice(lastIndex) })
  }
  return segments
}

function sanitizeAndDecorate(rawHtml: string, enableChips: boolean): string {
  const decorated = decorateFileChips(rawHtml, enableChips)
  return DOMPurify.sanitize(decorated, {
    ADD_ATTR: ['data-file-path', 'data-file-line', 'type'],
  })
}

function renderProseHtml(text: string, enableChips: boolean): string {
  const rawHtml = marked.parse(text, { gfm: true, breaks: true, async: false }) as string
  return sanitizeAndDecorate(rawHtml, enableChips)
}

function MermaidDiagram({ code }: { code: string }) {
  const id = useId().replace(/:/g, '_')
  const resolvedTheme = useUIStore(s => s.resolvedTheme)
  const dark = isDarkTheme(resolvedTheme)
  const [svg, setSvg] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let cancelled = false
    void import('mermaid')
      .then(async mod => {
        const mermaid = mod.default
        mermaid.initialize({
          startOnLoad: false,
          theme: dark ? 'dark' : 'default',
          securityLevel: 'strict',
        })
        const { svg: rendered } = await mermaid.render(`m_${id}`, code)
        if (!cancelled) {
          setSvg(rendered)
          setFailed(false)
        }
      })
      .catch(() => {
        if (!cancelled) setFailed(true)
      })
    return () => {
      cancelled = true
    }
  }, [code, dark, id])

  if (failed || !svg) {
    return <CodeViewer code={code} language="mermaid" />
  }

  return (
    <div
      className="my-2 flex justify-center overflow-x-auto rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-elevated)] p-4"
      dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(svg, { USE_PROFILES: { svg: true } }) }}
    />
  )
}

function ProseBlock({
  text,
  onOpenFile,
}: {
  text: string
  onOpenFile?: (path: string, line?: number) => void
}) {
  const enableChips = Boolean(onOpenFile)
  const [rendered, setRendered] = useState(() => renderProseHtml(text, enableChips))

  useEffect(() => {
    let cancelled = false
    const hasMath = /\$\$[\s\S]+?\$\$|\$[^\s$][^$\n]*?\$/.test(text)
    if (!hasMath) {
      setRendered(renderProseHtml(text, enableChips))
      return
    }
    void import('katex')
      .then(mod => {
        if (cancelled) return
        const katex = mod.default
        let replaced = text.replace(/\$\$([\s\S]+?)\$\$/g, (_m, expr: string) => {
          try {
            return `<div class="my-2 overflow-x-auto">${katex.renderToString(expr.trim(), { displayMode: true, throwOnError: false })}</div>`
          } catch {
            return expr
          }
        })
        replaced = replaced.replace(/\$([^\s$][^$\n]*?)\$/g, (_m, expr: string) => {
          try {
            return katex.renderToString(expr.trim(), { displayMode: false, throwOnError: false })
          } catch {
            return expr
          }
        })
        const rawHtml = marked.parse(replaced, { gfm: true, breaks: true, async: false }) as string
        setRendered(sanitizeAndDecorate(rawHtml, enableChips))
      })
      .catch(() => {
        if (!cancelled) setRendered(renderProseHtml(text, enableChips))
      })
    return () => {
      cancelled = true
    }
  }, [text, enableChips])

  const handleClick = (e: MouseEvent<HTMLDivElement>) => {
    if (!onOpenFile) return
    const target = (e.target as HTMLElement | null)?.closest<HTMLButtonElement>('button[data-file-path]')
    if (!target) return
    const path = target.dataset.filePath
    const lineRaw = target.dataset.fileLine
    if (path) {
      onOpenFile(path, lineRaw ? Number(lineRaw) : undefined)
    }
  }

  return (
    <div
      className="wc-prose"
      onClick={handleClick}
      dangerouslySetInnerHTML={{ __html: rendered }}
    />
  )
}

export function MarkdownRenderer({
  content,
  onOpenFile,
}: {
  content: string
  onOpenFile?: (path: string, line?: number) => void
}) {
  const segments = useMemo(() => splitFencedBlocks(content), [content])

  return (
    <div className="space-y-1.5">
      {segments.map((seg, idx) => {
        if (seg.kind === 'code') {
          return <CodeViewer key={idx} code={seg.code} language={seg.lang} />
        }
        if (seg.kind === 'mermaid') {
          return <MermaidDiagram key={idx} code={seg.code} />
        }
        return seg.text.trim() ? (
          <ProseBlock key={idx} text={seg.text} onOpenFile={onOpenFile} />
        ) : null
      })}
    </div>
  )
}
