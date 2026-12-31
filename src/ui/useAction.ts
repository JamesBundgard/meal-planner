import { ref, type Ref } from 'vue'
import { UserError } from '../domain/userError'

/** What to tell people about a failure. Details of those that they can't act on go to the console. */
export function messageFor(cause: unknown, fallback: string): string {
  if (cause instanceof UserError) return cause.message
  console.error(cause)
  return fallback
}

export interface Action {
  /** What went wrong the last time, for people. Empty when nothing did. */
  error: Ref<string>
  busy: Ref<boolean>
  /** Runs an action and says whether it was done. */
  run: (action: () => unknown) => Promise<boolean>
}

/** The way to run everything that can fail, so that no failure stays unseen. Show `error` near what people pressed. */
export function useAction(fallback = 'This could not be saved. Try again.'): Action {
  const error = ref('')
  const busy = ref(false)
  async function run(action: () => unknown): Promise<boolean> {
    error.value = ''
    busy.value = true
    try {
      await action()
      return true
    } catch (cause) {
      error.value = messageFor(cause, fallback)
      return false
    } finally {
      busy.value = false
    }
  }
  return { error, busy, run }
}

/** For ticks, moves and the like, which have no place of their own for a message. The app shows it over the page. */
export const { error: notice, run: act } = useAction()
