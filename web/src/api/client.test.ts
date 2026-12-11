import { afterEach, describe, expect, it, vi } from 'vitest'
import { api, jsonBody } from './client'

describe('api client retry behavior', () => {
  afterEach(() => {
    vi.useRealTimers()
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

  it.each([502, 503, 504])('retries transient gateway %i responses for GET requests', async status => {
    vi.useFakeTimers()
    const fetchMock = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(new Response('Proxy error: connect ECONNREFUSED', { status }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ items: [] })))
    vi.stubGlobal('fetch', fetchMock)

    const result = expect(api('/api/v1/workspaces')).resolves.toEqual({ items: [] })
    await vi.runAllTimersAsync()
    await result
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('reports a gateway outage clearly after bounded retries', async () => {
    vi.useFakeTimers()
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response('Proxy error: connect ECONNREFUSED', { status: 502 }),
    )
    vi.stubGlobal('fetch', fetchMock)
    const result = expect(api('/api/v1/bootstrap?workspace_id=secret')).rejects.toThrow(
      '无法连接 Windcode 服务（GET /api/v1/bootstrap）',
    )

    await vi.runAllTimersAsync()
    await result
    expect(fetchMock).toHaveBeenCalledTimes(7)
  })

  it('does not retry a non-idempotent POST after a gateway response', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response('Proxy error: connect ECONNREFUSED', { status: 502 }),
    )
    vi.stubGlobal('fetch', fetchMock)

    await expect(api('/api/v1/workspaces', jsonBody('POST', { path: '/tmp' }))).rejects.toThrow(
      'Proxy error: connect ECONNREFUSED',
    )
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('does not retry non-idempotent POST requests on network TypeError', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockRejectedValue(new TypeError('Failed to fetch'))
    vi.stubGlobal('fetch', fetchMock)

    await expect(api('/api/v1/workspaces', jsonBody('POST', { path: '/tmp' }))).rejects.toThrow(
      '无法连接 Windcode 服务（POST /api/v1/workspaces）',
    )
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('recovers when a workspace read fails for longer than the initial retry window', async () => {
    vi.useFakeTimers()
    const fetchMock = vi.fn<typeof fetch>()
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(new Response(JSON.stringify({ items: [] })))
    vi.stubGlobal('fetch', fetchMock)
    const result = expect(api('/api/v1/workspaces')).resolves.toEqual({ items: [] })
    await vi.runAllTimersAsync()
    await result
    expect(fetchMock).toHaveBeenCalledTimes(4)
  })

  it('retries a GET when the connection drops while reading its response body', async () => {
    const broken = new Response('')
    vi.spyOn(broken, 'json').mockRejectedValueOnce(new TypeError('Failed to fetch'))
    const fetchMock = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(broken)
      .mockResolvedValueOnce(new Response(JSON.stringify({ items: [] })))
    vi.stubGlobal('fetch', fetchMock)
    await expect(api('/api/v1/workspaces')).resolves.toEqual({ items: [] })
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('keeps network diagnostics bounded and excludes query secrets', async () => {
    vi.useFakeTimers()
    const fetchMock = vi.fn<typeof fetch>().mockRejectedValue(new TypeError('Failed to fetch'))
    vi.stubGlobal('fetch', fetchMock)
    const result = expect(api('/api/v1/bootstrap?token=secret')).rejects.toThrow(
      '无法连接 Windcode 服务（GET /api/v1/bootstrap）',
    )
    await vi.runAllTimersAsync()
    await result
    expect(fetchMock).toHaveBeenCalledTimes(7)
  })

  it('does not retry cancelled requests', async () => {
    const controller = new AbortController()
    controller.abort()
    const error = new DOMException('Aborted', 'AbortError')
    const fetchMock = vi.fn<typeof fetch>().mockRejectedValue(error)
    vi.stubGlobal('fetch', fetchMock)
    await expect(api('/api/v1/workspaces', { signal: controller.signal })).rejects.toBe(error)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('stops the pending GET backoff when the workspace request is cancelled', async () => {
    vi.useFakeTimers()
    const controller = new AbortController()
    const fetchMock = vi.fn<typeof fetch>().mockRejectedValue(new TypeError('Failed to fetch'))
    vi.stubGlobal('fetch', fetchMock)

    const pending = expect(api('/api/v1/bootstrap', { signal: controller.signal }))
      .rejects.toHaveProperty('name', 'AbortError')
    await vi.advanceTimersByTimeAsync(0)
    controller.abort()
    await pending
    await vi.runAllTimersAsync()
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
