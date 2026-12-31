import { liveQuery, type Subscription } from 'dexie'
import { onScopeDispose, shallowRef, watch, type ShallowRef, type WatchSource } from 'vue'
import { messageFor, notice } from './useAction'

/** How long a read may take before people hear about it. */
const PATIENCE = 5000

/**
 * A ref that follows a Dexie query. It is undefined until the first result. The query restarts when `source` changes.
 *
 * It rests while the page is hidden, and keeps its value then. Phones freeze hidden pages, and a page that is frozen in
 * the middle of a read keeps those tables locked for every other window of the app: a write there waits, and all later
 * reads wait for that write.
 */
export function useLiveQuery<T>(query: () => Promise<T>, source: WatchSource = () => null): ShallowRef<T | undefined> {
  const result = shallowRef<T>()
  let subscription: Subscription | undefined
  let timer: ReturnType<typeof setTimeout> | undefined

  function stop() {
    subscription?.unsubscribe()
    subscription = undefined
    clearTimeout(timer)
  }

  function start() {
    stop()
    if (document.visibilityState === 'hidden') return
    timer = setTimeout(() => (notice.value = 'This is taking longer than expected, try closing other tabs with this app open.'), PATIENCE)
    subscription = liveQuery(query).subscribe({
      next: (value) => {
        clearTimeout(timer)
        result.value = value
      },
      error: (cause: unknown) => {
        clearTimeout(timer)
        notice.value = messageFor(cause, 'Your data could not be read. Close the app and open it again.')
      },
    })
  }

  watch(source, start, { immediate: true })
  document.addEventListener('visibilitychange', start)
  onScopeDispose(() => {
    document.removeEventListener('visibilitychange', start)
    stop()
  })
  return result
}
