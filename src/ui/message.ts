import { shallowRef } from 'vue'
import type { IconName } from './icons'
import { act } from './useAction'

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

/** Says what was done, with a way to take it back while the message shows. */
export function sayWithUndo(text: string, undo: () => Promise<void>): void {
  say(text, {
    icon: 'undo',
    label: 'Undo',
    run: () => {
      endMessage()
      return act(undo)
    },
  })
}

export function endMessage(): void {
  message.value = undefined
}
