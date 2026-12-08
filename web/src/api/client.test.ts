import { afterEach, describe, expect, it, vi } from 'vitest'
import { api, jsonBody } from './client'

describe('api client retry behavior', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('retries transient TypeError network failures for GET requests', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ ok: true }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      )
    vi.stubGlobal('fetch', fetchMock)

    const result = await api<{ ok: boolean }>('/api/v1/workspaces')
    expect(result).toEqual({ ok: true })
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('does not retry non-idempotent POST requests on network TypeError', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockRejectedValue(new TypeError('Failed to fetch'))
    vi.stubGlobal('fetch', fetchMock)

    await expect(api('/api/v1/workspaces', jsonBody('POST', { path: '/tmp' }))).rejects.toThrow(
      'Failed to fetch',
    )
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('extracts FastAPI JSON error detail messages cleanly', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(
      new Response(JSON.stringify({ detail: 'API route not found' }), {
        status: 404,
        statusText: 'Not Found',
        headers: { 'Content-Type': 'application/json' },
      }),
    )
    vi.stubGlobal('fetch', fetchMock)

    await expect(api('/api/v1/mcp/catalog')).rejects.toThrow('API route not found')
  })
})
