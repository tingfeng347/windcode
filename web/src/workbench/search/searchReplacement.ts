import type { SearchMatch, SearchRequest } from '../shared/types.ts'

function applyCasePattern(replacement: string, original: string): string {
  if (!original || !replacement) return replacement
  if (original === original.toUpperCase() && original !== original.toLowerCase()) {
    return replacement.toUpperCase()
  }
  if (original === original.toLowerCase() && original !== original.toUpperCase()) {
    return replacement.toLowerCase()
  }
  const first = original[0]!
  const rest = original.slice(1)
  if (first === first.toUpperCase() && first !== first.toLowerCase() && rest === rest.toLowerCase()) {
    return replacement[0]!.toUpperCase() + replacement.slice(1).toLowerCase()
  }
  return replacement
}

function unescapeReplacement(template: string, row: SearchMatch): string {
  const captures = row.captures ?? [row.match]
  let out = ''
  let caseMode: 'u' | 'U' | 'l' | 'L' | null = null

  const pushChar = (text: string) => {
    if (!text) return
    if (caseMode === 'U') out += text.toUpperCase()
    else if (caseMode === 'L') out += text.toLowerCase()
    else if (caseMode === 'u') {
      out += text[0]!.toUpperCase() + text.slice(1)
      caseMode = null
    } else if (caseMode === 'l') {
      out += text[0]!.toLowerCase() + text.slice(1)
      caseMode = null
    } else {
      out += text
    }
  }

  for (let i = 0; i < template.length; i++) {
    const ch = template[i]!
    if (ch === '\\' && i + 1 < template.length) {
      const next = template[++i]!
      if (next === 'n') pushChar('\n')
      else if (next === 'r') pushChar('\r')
      else if (next === 't') pushChar('\t')
      else if (next === '\\') pushChar('\\')
      else if (next === 'u' || next === 'U' || next === 'l' || next === 'L') caseMode = next
      else if (next === 'E') caseMode = null
      else pushChar(next)
      continue
    }
    if (ch === '$' && i + 1 < template.length) {
      const next = template[i + 1]!
      if (next === '$') {
        i++
        pushChar('$')
        continue
      }
      if (next === '&') {
        i++
        pushChar(captures[0] ?? row.match)
        continue
      }
      if (next === '0') {
        i++
        pushChar(captures[0] ?? row.match)
        continue
      }
      const digits = /^([1-9]\d?)/.exec(template.slice(i + 1))
      if (digits) {
        i += digits[1]!.length
        const idx = Number(digits[1])
        pushChar(captures[idx] ?? '')
        continue
      }
    }
    pushChar(ch)
  }
  return out
}

/** Use Monaco-compatible replacement syntax for both inline preview and disk edits. */
export function replacementFor(request: SearchRequest, value: string, preserveCase: boolean) {
  return (row: SearchMatch): string => {
    const replaced = request.regex ? unescapeReplacement(value, row) : value
    return preserveCase ? applyCasePattern(replaced, row.match) : replaced
  }
}

/** Only request groups referenced by the replacement. A doubled dollar is literal. */
export function referencedGroups(value: string): number[] {
  const groups = new Set<number>()
  for (const token of value.matchAll(/\$\$|\$([1-9]\d?)/g)) {
    if (token[1]) groups.add(Number(token[1]))
  }
  return [...groups].sort((a, b) => a - b)
}
