// Server-Sent Events read with fetch instead of EventSource: fetch can send the app's device token
// (EventSource cannot set headers). Only what the sync needs: open, the "changed" event, reconnect.
import type { EventSourceLike } from './engine'

const RETRY_MS = 3000
const CONNECTING = 0
const OPEN = 1
const CLOSED = 2

export function fetchEventSource(url: string, send: typeof fetch): EventSourceLike {
  const aborter = new AbortController()
  let timer: ReturnType<typeof setTimeout> | undefined
  const source = Object.assign(new EventTarget(), {
    readyState: CONNECTING,
    close() {
      source.readyState = CLOSED
      clearTimeout(timer)
      aborter.abort()
    },
  })
  const fire = (type: string) => source.dispatchEvent(new Event(type))

  async function connect() {
    let res: Response
    try {
      res = await send(url, { headers: { accept: 'text/event-stream' }, signal: aborter.signal })
    } catch {
      return retry()
    }
    if (!res.ok || !res.body) {
      // Signed out, wrong server, …: stay closed like EventSource; the engine opens it again later.
      source.readyState = CLOSED
      return fire('error')
    }
    source.readyState = OPEN
    fire('open')
    const reader = res.body.pipeThrough(new TextDecoderStream()).getReader()
    let buffer = ''
    try {
      for (;;) {
        const { value, done } = await reader.read()
        if (done) break
        buffer += value
        const blocks = buffer.split('\n\n')
        buffer = blocks.pop()!
        for (const block of blocks) {
          const name = /^event: ?(.*)$/m.exec(block)?.[1].trim()
          if (name) fire(name)
        }
      }
    } catch {
      // aborted or network gone
    }
    retry()
  }

  function retry() {
    if (source.readyState === CLOSED) return
    source.readyState = CONNECTING
    fire('error')
    timer = setTimeout(() => void connect(), RETRY_MS)
  }

  void connect()
  return source
}
