import { shallowRef } from 'vue'
import type { IconName } from './icons'

/** Something to do about what the message says, for as long as it shows. */
export interface MessageAction {
  icon: IconName
  label: string
  run: () => unknown
}

/** `AppMessage` shows it over the page for a moment. */
export interface Message {
  text: string
  action?: MessageAction
}
export const message = shallowRef<Message>()

/** A short word about what was just done, in place of the last one. Failures go to `act`. */
export function say(text: string, action?: MessageAction): void {
  message.value = { text, action }
}

export function endMessage(): void {
  message.value = undefined
}
