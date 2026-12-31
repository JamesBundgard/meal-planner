import { ref } from 'vue'

/** A short word about what was just done. The app shows it over the page for a moment. Failures go to `act`. */
export const message = ref('')
let timer: ReturnType<typeof setTimeout> | undefined

export function say(text: string): void {
  message.value = text
  clearTimeout(timer)
  timer = setTimeout(() => (message.value = ''), 4000)
}
