import type { RouterScrollBehavior } from 'vue-router'

/** Waits until the page is long enough to scroll to `top`: its lists come from the database, after the page itself. */
export function untilLongEnough(top: number): Promise<boolean> {
  const page = document.documentElement
  const isLongEnough = () => page.scrollHeight >= top + window.innerHeight
  if (isLongEnough()) return Promise.resolve(true)
  return new Promise((resolve) => {
    const stop = new AbortController()
    const finish = (scroll: boolean) => {
      observer.disconnect()
      clearTimeout(timer)
      stop.abort()
      resolve(scroll)
    }
    const observer = new ResizeObserver(() => isLongEnough() && finish(true))
    observer.observe(document.body)
    // The list can be shorter than it was. Then its end is the nearest place.
    const timer = setTimeout(() => finish(true), 3000)
    // People who scroll or type have found another place.
    for (const event of ['wheel', 'touchmove', 'keydown', 'pointerdown']) addEventListener(event, () => finish(false), { signal: stop.signal, passive: true })
  })
}

/** Going back returns to the same place on the page. Every other page opens at its top. */
export const scrollBehavior: RouterScrollBehavior = async (to, from, saved) => {
  if (saved) return (await untilLongEnough(saved.top)) && saved
  return to.path === from.path ? false : { top: 0 }
}
