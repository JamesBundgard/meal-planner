import { onScopeDispose, ref, type Ref } from 'vue'
import { addDays, fromDay, toDay } from '../domain/dates'

/** Today as a local day. It changes at midnight, and when people come back to a page that slept through it. */
export function useToday(): Ref<string> {
  const today = ref(toDay(new Date()))
  let timer: ReturnType<typeof setTimeout> | undefined
  function look() {
    clearTimeout(timer)
    today.value = toDay(new Date())
    timer = setTimeout(look, fromDay(addDays(today.value, 1)).getTime() - Date.now() + 50)
  }
  look()
  document.addEventListener('visibilitychange', look)
  onScopeDispose(() => {
    document.removeEventListener('visibilitychange', look)
    clearTimeout(timer)
  })
  return today
}
