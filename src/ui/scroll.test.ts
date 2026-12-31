// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import type { RouteLocationNormalized } from 'vue-router'
import { scrollBehavior } from './scroll'

let height = 0
let resized = () => {}
const go = (to: string, from: string, top?: number) =>
  scrollBehavior({ path: to } as RouteLocationNormalized as never, { path: from } as never, top === undefined ? null : { left: 0, top }) as Promise<unknown>

beforeEach(() => {
  vi.useFakeTimers()
  height = window.innerHeight
  vi.spyOn(document.documentElement, 'scrollHeight', 'get').mockImplementation(() => height)
  vi.stubGlobal('ResizeObserver', class {
    constructor(callback: () => void) { resized = callback }
    observe() {}
    disconnect() {}
  })
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

test('a new page opens at its top, and a change of the same page stays where it is', async () => {
  expect(await go('/recipes/soup', '/recipes')).toEqual({ top: 0 })
  expect(await go('/recipes', '/recipes')).toBe(false)
})

test('going back waits for the content before it scrolls', async () => {
  const done = vi.fn()
  const place = go('/recipes', '/recipes/soup', 2000).then((result) => (done(), result))
  await vi.advanceTimersByTimeAsync(500)
  resized()
  await vi.advanceTimersByTimeAsync(0)
  expect(done).not.toHaveBeenCalled()
  height = 5000
  resized()
  expect(await place).toMatchObject({ top: 2000 })
})

test('going back does not pull people away once they scroll themselves', async () => {
  const place = go('/recipes', '/recipes/soup', 2000)
  window.dispatchEvent(new Event('wheel'))
  expect(await place).toBe(false)
})
