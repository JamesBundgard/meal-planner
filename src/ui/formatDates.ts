import { addDays, fromDay } from '../domain/dates'

export const formatDay = (day: string, options: Intl.DateTimeFormatOptions): string => fromDay(day).toLocaleDateString(undefined, options)

export const formatWeekday = (day: string): string => formatDay(day, { weekday: 'long' })

/** From its Monday `start` to its Sunday. The year is only there when it is another one than this. */
export function formatWeek(start: string): string {
  const isOther = new Date().getFullYear() !== Number(start.slice(0, 4))
  const options: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric', ...(isOther && { year: 'numeric' }) }
  return `${formatDay(start, options)} – ${formatDay(addDays(start, 6), options)}`
}
