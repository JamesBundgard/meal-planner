import { liveQuery, type Subscription } from 'dexie'
import { onScopeDispose, shallowRef, watch, type ShallowRef, type WatchSource } from 'vue'
import { messageFor, notice } from './useAction'

/** A ref that follows a Dexie query. It is undefined until the first result. The query restarts when `source` changes. */
export function useLiveQuery<T>(query: () => Promise<T>, source: WatchSource = () => null): ShallowRef<T | undefined> {
  const result = shallowRef<T>()
  let subscription: Subscription | undefined
  watch(
    source,
    () => {
      subscription?.unsubscribe()
      subscription = liveQuery(query).subscribe({
        next: (value) => (result.value = value),
        error: (cause: unknown) => (notice.value = messageFor(cause, 'Your data could not be read. Close the app and open it again.')),
      })
    },
    { immediate: true },
  )
  onScopeDispose(() => subscription?.unsubscribe())
  return result
}
