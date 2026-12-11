import { describe, expect, it } from 'vitest'
import { applyEnvelope, groupTranscriptItems, recordsToTranscript } from './lib/transcript'
import type { SessionRecord, TranscriptItem } from './types'

describe('transcript projection and grouping', () => {
  it('groups consecutive tool calls into an ActivityGroup', () => {
    let items: TranscriptItem[] = []
    items = applyEnvelope(items, {
      type: 'run.event',
      run_id: 'r1',
      payload: { kind: 'run_started', event_id: 'e1', prompt: 'Inspect codebase' },
    })
    items = applyEnvelope(items, {
      type: 'run.event',
      run_id: 'r1',
      payload: {
        kind: 'tool_started',
        event_id: 'e2',
        call_id: 'c1',
        tool_name: 'read_file',
        arguments: { path: 'a.py' },
      },
    })
    items = applyEnvelope(items, {
      type: 'run.event',
      run_id: 'r1',
      payload: {
        kind: 'tool_started',
        event_id: 'e3',
        call_id: 'c2',
        tool_name: 'grep',
        arguments: { pattern: 'foo' },
      },
    })
    items = applyEnvelope(items, {
      type: 'run.event',
      run_id: 'r1',
      payload: {
        kind: 'tool_finished',
        event_id: 'e4',
        call_id: 'c1',
        result: { output: 'ok', is_error: false },
      },
    })
    items = applyEnvelope(items, {
      type: 'run.event',
      run_id: 'r1',
      payload: { kind: 'text_delta', event_id: 'e5', turn: 1, text: 'Done!' },
    })

    const display = groupTranscriptItems(items)
    expect(display).toHaveLength(3)
    expect(display[0].type).toBe('user')
    expect(display[1].type).toBe('activity_group')
    if (display[1].type === 'activity_group') {
      expect(display[1].tools).toHaveLength(2)
      expect(display[1].tools[0].status).toBe('done')
      expect(display[1].tools[1].status).toBe('running')
    }
    expect(display[2].type).toBe('assistant')
  })

  it('recovers tool calls and results from session records', () => {
    const records: SessionRecord[] = [
      {
        record_id: 'r1',
        parent_id: null,
        record_type: 'conversation_message',
        created_at: '2026-12-07T10:00:00Z',
        payload: { role: 'user', content: [{ type: 'text', text: 'Check README' }] },
      },
      {
        record_id: 'r2',
        parent_id: 'r1',
        record_type: 'conversation_message',
        created_at: '2026-12-07T10:00:01Z',
        payload: {
          role: 'assistant',
          content: [
            { type: 'tool_call', call_id: 'c1', name: 'read_file', arguments: { path: 'README.md' } },
          ],
        },
      },
      {
        record_id: 'r3',
        parent_id: 'r2',
        record_type: 'conversation_message',
        created_at: '2026-12-07T10:00:02Z',
        payload: {
          role: 'tool',
          content: [{ type: 'tool_result', call_id: 'c1', output: 'hello world', is_error: false }],
        },
      },
    ]

    const items = recordsToTranscript(records)
    expect(items).toHaveLength(2)
    expect(items[1].type).toBe('tool')
    if (items[1].type === 'tool') {
      expect(items[1].status).toBe('done')
      expect(items[1].output).toBe('hello world')
    }
  })
})
