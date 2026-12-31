// @vitest-environment happy-dom
import { effectScope } from 'vue'
import { afterEach, expect, test, vi } from 'vitest'
import { useToday } from './useToday'

afterEach(() => void vi.useRealTimers())

test('today is the local day, and changes at midnight and after a sleep', () => {
  // Late in the evening it is tomorrow already in UTC, or still yesterday, depending on where people are.
  vi.useFakeTimers({ now: new Date(2026, 11, 31, 23, 59, 30) })
  const scope = effectScope()
  const today = scope.run(useToday)!
  expect(today.value).toBe('2026-12-31')
  vi.advanceTimersByTime(29_000)
  expect(today.value).toBe('2026-12-31')
  vi.advanceTimersByTime(2_000)
  expect(today.value).toBe('2027-01-01')
  vi.setSystemTime(new Date(2027, 0, 5, 0, 0, 10))
  document.dispatchEvent(new Event('visibilitychange'))
  expect(today.value).toBe('2027-01-05')
  scope.stop()
  expect(vi.getTimerCount()).toBe(0)
})
