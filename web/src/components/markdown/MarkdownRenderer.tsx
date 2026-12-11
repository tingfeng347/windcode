import { useEffect, useId, useMemo, useState } from 'react'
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

function renderProseHtml(text: string): string {
  // Replace $$...$$ display math and $...$ inline math before marked if katex loaded synchronously?
  // Marked handles standard GFM cleanly; sanitize output via DOMPurify.
  const rawHtml = marked.parse(text, { gfm: true, breaks: true, async: false }) as string
  return DOMPurify.sanitize(rawHtml)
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

function ProseBlock({ text }: { text: string }) {
  const [rendered, setRendered] = useState(() => renderProseHtml(text))

  useEffect(() => {
    let cancelled = false
    const hasMath = /\$\$[\s\S]+?\$\$|\$[^\s$][^$\n]*?\$/.test(text)
    if (!hasMath) {
      setRendered(renderProseHtml(text))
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
        setRendered(DOMPurify.sanitize(rawHtml))
      })
      .catch(() => {
        if (!cancelled) setRendered(renderProseHtml(text))
      })
    return () => {
      cancelled = true
    }
  }, [text])

  return <div className="wc-prose" dangerouslySetInnerHTML={{ __html: rendered }} />
}

export function MarkdownRenderer({ content }: { content: string }) {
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
        return seg.text.trim() ? <ProseBlock key={idx} text={seg.text} /> : null
      })}
    </div>
  )
}
