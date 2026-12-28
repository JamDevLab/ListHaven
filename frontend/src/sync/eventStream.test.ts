import { describe, expect, it, vi } from 'vitest'
import { fetchEventSource } from './eventStream'

/** A response whose body the test writes chunk by chunk. */
function streamResponse() {
  let push!: (text: string) => void
  let end!: () => void
  const body = new ReadableStream<Uint8Array>({
    start(c) {
      push = (text) => c.enqueue(new TextEncoder().encode(text))
      end = () => c.close()
    },
  })
  return { response: new Response(body, { headers: { 'content-type': 'text/event-stream' } }), push: (t: string) => push(t), end: () => end() }
}

const seen = (source: EventTarget) => {
  const events: string[] = []
  for (const type of ['open', 'changed', 'error']) source.addEventListener(type, () => events.push(type))
  return events
}

describe('event stream over fetch', () => {
  it('opens, reports "changed" events (also split across chunks) and ignores comments', async () => {
    const s = streamResponse()
    const source = fetchEventSource('/api/v1/sync/events', async () => s.response)
    const events = seen(source)
    s.push(': connected\n\n')
    await vi.waitFor(() => expect(events).toEqual(['open']))
    expect(source.readyState).toBe(1)
    s.push('event: chan')
    s.push('ged\ndata: \n\n: ping\n\n')
    await vi.waitFor(() => expect(events).toEqual(['open', 'changed']))
    source.close()
    expect(source.readyState).toBe(2)
  })

  it('gives up on an HTTP error (closed), so the engine can open it again later', async () => {
    const source = fetchEventSource('/x', async () => new Response('', { status: 401 }))
    const events = seen(source)
    await vi.waitFor(() => expect(events).toEqual(['error']))
    expect(source.readyState).toBe(2)
  })

  it('reconnects by itself after the stream ends', async () => {
    vi.useFakeTimers()
    try {
      const streams = [streamResponse(), streamResponse()]
      let calls = 0
      const source = fetchEventSource('/x', async () => streams[calls++].response)
      const events = seen(source)
      streams[0].push(': connected\n\n')
      streams[0].end()
      await vi.waitFor(() => expect(events).toEqual(['open', 'error']))
      expect(source.readyState).toBe(0) // connecting again
      await vi.advanceTimersByTimeAsync(5_000)
      expect(calls).toBe(2)
      source.close()
    } finally {
      vi.useRealTimers()
    }
  })
})
