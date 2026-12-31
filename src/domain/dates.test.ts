import { expect, test } from 'vitest'
import { addDays, weekDays, weekFrom, weekStart } from './dates'

test('weeks start on Monday', () => {
  expect(weekStart('2026-12-30')).toBe('2026-12-28')
  expect(weekStart('2026-12-28')).toBe('2026-12-28')
  expect(weekStart('2027-01-03')).toBe('2026-12-28')
})

test('days cross month, year and clock changes', () => {
  expect(weekDays('2026-12-28').at(-1)).toBe('2027-01-03')
  expect(addDays('2027-03-13', 2)).toBe('2027-03-15')
  expect(addDays('2027-03-01', -1)).toBe('2027-02-28')
})

test('an invalid week falls back to this week', () => {
  const current = weekFrom(undefined)
  expect(weekFrom('2026-02-31')).toBe(current)
  expect(weekFrom('soon')).toBe(current)
  expect(weekFrom('2026-12-31')).toBe('2026-12-28')
})
