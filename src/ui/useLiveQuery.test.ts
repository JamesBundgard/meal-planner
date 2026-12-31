// @vitest-environment happy-dom
import 'fake-indexeddb/auto'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { effectScope } from 'vue'
import { notice } from './useAction'
import { useLiveQuery } from './useLiveQuery'
import { db } from '../data/db'

const show = (state: DocumentVisibilityState) => {
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue(state)
  document.dispatchEvent(new Event('visibilitychange'))
}
const add = (key: string) => db.choices.put({ key, isStaple: true })
const pause = () => new Promise((done) => setTimeout(done, 50))

beforeEach(() => db.choices.clear())
afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
  notice.value = ''
})

it('reads nothing while the page is hidden, and catches up after that', async () => {
  const read = vi.fn(() => db.choices.count())
  const scope = effectScope()
  const count = scope.run(() => useLiveQuery(read))!
  await vi.waitFor(() => expect(count.value).toBe(0))

  show('hidden')
  read.mockClear()
  await add('one')
  await pause()
  expect(read).not.toHaveBeenCalled()
  expect(count.value).toBe(0)

  show('visible')
  await vi.waitFor(() => expect(count.value).toBe(1))
  scope.stop()
})

it('says so when a read does not answer', async () => {
  vi.useFakeTimers()
  const scope = effectScope()
  scope.run(() => useLiveQuery(() => new Promise(() => {})))
  await vi.advanceTimersByTimeAsync(4900)
  expect(notice.value).toBe('')
  await vi.advanceTimersByTimeAsync(200)
  expect(notice.value).toBe('This is taking longer than expected, try closing other tabs with this app open.')
  scope.stop()
})
