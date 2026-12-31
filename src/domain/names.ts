import * as v from 'valibot'

export const cleanName = (name: string): string => name.trim().replace(/\s+/g, ' ')

/** Names match when they differ only in case and spaces. */
export const nameKey = (name: string): string => cleanName(name).toLowerCase()

/** For lists by name: "Week 2" comes before "Week 10". */
export const byName = (a: { name: string }, b: { name: string }): number =>
  a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })

/** Text that is more than spaces. */
export const FilledText = v.pipe(v.string(), v.regex(/\S/))
