import { reactive } from 'vue'

/** How long a row stays where it is after the last tick, so that nothing moves under a finger that ticks several. */
export const PAUSE = 1500

/** Rows that were ticked or unticked a moment ago, with where they show until the pause is over. */
const held = reactive(new Map<string, boolean>())
let timer: ReturnType<typeof setTimeout> | undefined

/** Whether an item shows in the cart. */
export const isInCart = (id: string, isTicked: boolean): boolean => held.get(id) ?? isTicked

/** Keeps a row in its place for the pause. Call it before the tick changes. Ticking it back in time leaves it there. */
export function hold(id: string, isTicked: boolean): void {
  held.set(id, isInCart(id, isTicked))
  clearTimeout(timer)
  timer = setTimeout(settle, PAUSE)
}

/** Ends the pause, also when people leave the list. */
export function settle(): void {
  clearTimeout(timer)
  held.clear()
}
