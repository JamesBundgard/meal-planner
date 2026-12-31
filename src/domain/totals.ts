import * as v from 'valibot'
import { COUNTED, measureOf, type Amount } from './units'

/** An amount in one of BASE_UNITS for measures, otherwise in a counted unit such as "can". */
export const MeasuredSchema = v.object({
  amount: v.number(),
  /** Empty for things counted by themselves, such as onions. */
  unit: v.string(),
  /** What sets counted things apart, such as "large". */
  size: v.optional(v.string()),
})
export type Measured = v.InferOutput<typeof MeasuredSchema>

/** How much to buy. */
export interface Total extends Measured {
  /** The whole amount in another way, such as 2 cans for 30 ounces. Missing when a part of it has none. */
  equivalents?: Measured[]
  /** The unit that someone chose to see it in, by its name. Without it, the list takes the one that reads best. */
  shownIn?: string
}

/** Extra beyond the stated amounts, as in "plus extra for serving". */
export const EXTRA = 'extra'
/** Repeats of a line that has no ingredient. */
export const TIMES = 'times'

/** What one fruit gives: juice in teaspoons, then grated zest in teaspoons. */
export const FRUIT: Record<string, [juice: number, zest: number]> = { lemon: [9, 3], lime: [6, 2], orange: [12, 4] }

const CONTAINER = new RegExp(`^(?:(.+) )?(${COUNTED.join('|')})$`)

/** An amount of a recipe in the units that the list adds up in. */
export function toTotal({ quantity, unit = '' }: Amount, equivalent?: Amount): Total {
  const measure = measureOf(unit)
  const [, size, container] = CONTAINER.exec(unit) ?? []
  const total: Total = measure
    ? { amount: quantity * measure.factor, unit: measure.base }
    : { amount: quantity, unit: container ?? '', ...((size ?? !container) && unit && { size: size ?? unit }) }
  return equivalent ? { ...total, equivalents: [toTotal(equivalent)] } : total
}

const sameKind = (a: Measured, b: Measured) => a.unit === b.unit && a.size === b.size

/** Adds amounts to a total. Only the same kind adds up: volume stays apart from weight, and one can size from another. */
export function addAmounts(total: Total[], amounts: Total[], factor: number): void {
  for (const { equivalents, ...amount } of amounts) {
    const scaled: Total[] | undefined = equivalents && []
    if (scaled) addAmounts(scaled, equivalents!, factor)
    const same = total.find((other) => sameKind(other, amount))
    if (!same) total.push({ ...amount, amount: amount.amount * factor, ...(scaled && { equivalents: scaled }) })
    else {
      same.amount += amount.amount * factor
      // A sum of only some of the equivalents would look like the whole.
      if (scaled && same.equivalents) addAmounts(same.equivalents, scaled, 1)
      else delete same.equivalents
    }
  }
}

/** Whether any part of it can be used or bought. */
export const isDivisible = (unit: string): boolean => measureOf(unit) !== undefined || unit === TIMES
/** Nobody sells ⅓ of an onion or can, so counted things round up. The margin absorbs rounding errors. */
export const toBuy = ({ amount, unit }: Measured): number => (isDivisible(unit) ? amount : Math.ceil(amount - 0.001))

/** Whether more has to be bought than before. */
export function needsMore(before: Measured[], after: Measured[]): boolean {
  return after.some((amount) => {
    const old = before.find((other) => sameKind(other, amount))
    return !old || toBuy(amount) > toBuy(old) + 0.001
  })
}
