import { beforeEach, describe, expect, it, vi } from 'vitest'
import { applyThemeToDocument } from './themes'

describe('applyThemeToDocument', () => {
  beforeEach(() => {
    document.documentElement.removeAttribute('data-theme')
    document.documentElement.removeAttribute('data-appearance')
    document.body.removeAttribute('data-ds-dark-theme')
    document.body.removeAttribute('data-dvw-palette')
  })

  it('sets light theme attributes and clears dark attribute', () => {
    document.body.setAttribute('data-ds-dark-theme', '')
    const resolved = applyThemeToDocument('white')
    expect(resolved).toBe('white')
    expect(document.documentElement.dataset.theme).toBe('white')
    expect(document.documentElement.dataset.appearance).toBe('light')
    expect(document.body.hasAttribute('data-ds-dark-theme')).toBe(false)
    expect(document.body.getAttribute('data-dvw-palette')).toBe('light')
  })

  it('sets dark theme attributes on body and html', () => {
    const resolved = applyThemeToDocument('ink')
    expect(resolved).toBe('ink')
    expect(document.documentElement.dataset.theme).toBe('ink')
    expect(document.documentElement.dataset.appearance).toBe('dark')
    expect(document.body.hasAttribute('data-ds-dark-theme')).toBe(true)
    expect(document.body.getAttribute('data-dvw-palette')).toBe('dark')
  })

  it('sets eyecare palette attribute while keeping light appearance', () => {
    const resolved = applyThemeToDocument('eyecare')
    expect(resolved).toBe('eyecare')
    expect(document.documentElement.dataset.theme).toBe('eyecare')
    expect(document.documentElement.dataset.appearance).toBe('light')
    expect(document.body.hasAttribute('data-ds-dark-theme')).toBe(false)
    expect(document.body.getAttribute('data-dvw-palette')).toBe('eyecare')
  })

  it('resolves system preference dynamically', () => {
    vi.stubGlobal(
      'matchMedia',
      vi.fn().mockImplementation(() => ({
        matches: true,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })),
    )
    const resolved = applyThemeToDocument('system')
    expect(resolved).toBe('ink')
    expect(document.body.hasAttribute('data-ds-dark-theme')).toBe(true)
  })
})
