import { describe, expect, it } from 'vitest'
import { referencedGroups, replacementFor } from './searchReplacement'

describe('searchReplacement', () => {
  it('collects referenced capture groups while ignoring escaped $$', () => {
    expect(referencedGroups('$$1 $2 prefix $10 $2')).toEqual([2, 10])
    expect(referencedGroups('literal $$ text')).toEqual([])
  })

  it('replaces static and regex capture groups with escapes', () => {
    const staticFn = replacementFor({ query: 'foo', regex: false }, 'bar$1', false)
    expect(staticFn({ path: 'a.ts', line: 1, column: 1, match: 'foo', preview: 'foo', lineHash: 'h1' })).toBe('bar$1')

    const regexFn = replacementFor({ query: '(\\w+)-(\\d+)', regex: true }, '$2:$1\\n$$done', false)
    expect(
      regexFn({
        path: 'a.ts',
        line: 1,
        column: 1,
        match: 'abc-42',
        captures: ['abc-42', 'abc', '42'],
        preview: 'abc-42',
        lineHash: 'h2',
      }),
    ).toBe('42:abc\n$done')
  })

  it('preserves uppercase, lowercase, and capitalized case patterns', () => {
    const fn = replacementFor({ query: 'item', regex: false }, 'entry', true)
    expect(fn({ path: 'a.ts', line: 1, column: 1, match: 'ITEM', preview: 'ITEM', lineHash: 'h3' })).toBe('ENTRY')
    expect(fn({ path: 'a.ts', line: 1, column: 1, match: 'item', preview: 'item', lineHash: 'h4' })).toBe('entry')
    expect(fn({ path: 'a.ts', line: 1, column: 1, match: 'Item', preview: 'Item', lineHash: 'h5' })).toBe('Entry')
  })
})
