import * as v from 'valibot'

/** Dates are local days written as YYYY-MM-DD, so they never shift with the time zone. */
export function toDay(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

export function fromDay(day: string): Date {
  const [year, month, date] = day.split('-').map(Number)
  return new Date(year!, month! - 1, date!)
}

export function addDays(day: string, count: number): string {
  const date = fromDay(day)
  date.setDate(date.getDate() + count)
  return toDay(date)
}

/** How many days later `to` is. Negative when it is earlier. A change of the clock makes no difference. */
export function daysBetween(from: string, to: string): number {
  const [a, b] = [from, to].map((day) => {
    const [year, month, date] = day.split('-').map(Number)
    return Date.UTC(year!, month! - 1, date!)
  })
  return Math.round((b! - a!) / 86_400_000)
}

/** The Monday on or before a day. */
export function weekStart(day: string): string {
  return addDays(day, -dayIndex(day))
}

export function weekDays(start: string): string[] {
  return Array.from({ length: 7 }, (_, index) => addDays(start, index))
}

/** The place of a day in its week. Day 0 is Monday. */
export type DayIndex = 0 | 1 | 2 | 3 | 4 | 5 | 6
export const DAY_INDEXES: readonly DayIndex[] = [0, 1, 2, 3, 4, 5, 6]
export const dayIndex = (day: string): DayIndex => DAY_INDEXES[(fromDay(day).getDay() + 6) % 7]!

export const isDay = (value: unknown): value is string => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && toDay(fromDay(value)) === value

/** The week in a URL, or this week when it is missing or not a date. */
export function weekFrom(value: unknown): string {
  return weekStart(isDay(value) ? value : toDay(new Date()))
}

export const DaySchema = v.pipe(v.string(), v.check((day: string): boolean => isDay(day)))
