import { liveQuery } from 'dexie'
import { tickLeft } from '../components/motion'

/**
 * A database query that updates itself whenever the data changes (Dexie liveQuery).
 * `deps` reads the reactive values the query depends on; Dexie runs the query later
 * (in a timer), so Svelte could not see reads inside `query` itself.
 * Call it during component setup; the subscription ends with the component.
 */
export function live<D, T>(deps: () => D, query: (deps: D) => Promise<T>, initial: T): { readonly current: T } {
  let current = $state.raw(initial)
  $effect(() => {
    const d = deps()
    let timer: ReturnType<typeof setTimeout> | undefined
    const sub = liveQuery(() => query(d)).subscribe({
      next: (value) => {
        clearTimeout(timer)
        const wait = tickLeft()
        if (wait) timer = setTimeout(() => (current = value), wait)
        else current = value
      },
      error: (err) => console.error(err),
    })
    return () => {
      clearTimeout(timer)
      sub.unsubscribe()
    }
  })
  return {
    get current() {
      return current
    },
  }
}
