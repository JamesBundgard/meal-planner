import type { RecipeIngredient } from './ingredient'
import { EXTRA, isDivisible, TIMES, toBuy, toTotal, type Measured, type Total } from './totals'
import { COUNTED, measureOf, PACKAGES, pickVolume, toFraction, type Amount, type CountedUnit } from './units'

/** What people can count an item in, by hand. No unit is for things counted by themselves, such as onions. */
const RARE: ReadonlySet<string> = new Set<CountedUnit>(['pinch', 'dash', 'handful', 'sheet', 'leaf', 'ear', 'rib', 'strip'])
export const UNIT_CHOICES: string[] = [
  '', ...COUNTED.filter((unit) => PACKAGES.has(unit)), 'ounce', 'pound', 'gram', 'kilogram',
  'teaspoon', 'tablespoon', 'cup', 'fluid ounce', 'milliliter', 'liter',
  ...COUNTED.filter((unit) => !PACKAGES.has(unit) && !RARE.has(unit)),
]

const withUnit = (quantity: number, unit = ''): Amount => ({ quantity, ...(unit && { unit }) })

/** An amount that someone chose. It keeps its unit, also where another one would read better. */
export function toChosen({ quantity, unit = '' }: Amount): Total {
  return unit === TIMES ? { amount: quantity, unit: TIMES } : { ...toTotal({ quantity, unit }), shownIn: unit }
}

/** A total as the list shows it, in the unit that reads best unless someone chose one. With `exact`, nothing is rounded up. */
export function toAmount(total: Total, exact = false): Amount {
  const { amount, unit, size, shownIn, equivalents } = total
  if (shownIn !== undefined) return withUnit(amount / (measureOf(shownIn)?.factor ?? 1), shownIn)
  const value = !exact ? toBuy(total) : isDivisible(unit) ? amount : toFraction(amount)
  if (unit === 'tsp') {
    const picked = pickVolume(value, exact)
    return withUnit(picked.value, picked.unit)
  }
  // Labels of cans give ounces, also above a pound.
  const isCanned = equivalents?.some((other) => other.unit === 'can')
  if (unit === 'oz') return value < 15.99 || isCanned ? withUnit(value, 'ounce') : withUnit(value / 16, 'pound')
  if (unit === 'g') return value < 1000 ? withUnit(value, 'gram') : withUnit(value / 1000, 'kilogram')
  if (unit === 'ml') return value < 1000 ? withUnit(value, 'milliliter') : withUnit(value / 1000, 'liter')
  return withUnit(value, [size, unit].filter(Boolean).join(' '))
}

/** The parts of an amount that people can change, with the numbers that the list shows. "Extra for serving" has no number. */
export const toParts = (amounts: Total[]): Amount[] =>
  amounts.filter(({ unit }) => unit !== EXTRA).map((total) => {
    const { quantity, unit } = toAmount(total)
    return withUnit(total.shownIn === undefined && quantity >= 10 && quantity % 0.25 ? Math.round(quantity) : quantity, unit)
  })

const STEPS: Record<string, number> = { teaspoon: 0.25, tablespoon: 0.25, cup: 0.25, pound: 0.25, kilogram: 0.25, liter: 0.25, gram: 50, milliliter: 50 }
/** How much one press on plus or minus changes. */
export const stepOf = (unit = ''): number => STEPS[unit] ?? 1

/** The next whole step up or down. Undefined when that would be nothing. An empty amount goes up to one step. */
export function stepFrom({ quantity = 0, unit }: Partial<Amount>, direction: 1 | -1): Amount | undefined {
  const step = stepOf(unit)
  const steps = quantity / step
  const next = direction > 0 ? Math.floor(steps + 0.001) + 1 : Math.ceil(steps - 0.001) - 1
  return next < 1 ? undefined : withUnit(next * step, unit)
}

/** How much of one unit of the list another one is. Volume never becomes weight. */
const FACTORS: Record<string, number> = { 'oz g': 28.3495, 'g oz': 1 / 28.3495, 'tsp ml': 4.92892, 'ml tsp': 1 / 4.92892 }

function findFactor(from: Measured, to: Measured, known: Total[]): number | undefined {
  if (from.unit === to.unit) return measureOf(to.unit) && 1
  if (FACTORS[`${from.unit} ${to.unit}`]) return FACTORS[`${from.unit} ${to.unit}`]
  const pairs = known.flatMap(({ equivalents = [], ...total }) => equivalents.flatMap((other) => [[total, other], [other, total]] as const))
  const pair = pairs.find(([a, b]) => a.unit === from.unit && b.unit === to.unit && a.amount > 0 && b.amount > 0)
  return pair && pair[1].amount / pair[0].amount
}

/** A number that suits the unit: a fraction for kitchen measures, and whole things to buy. */
function tidy(quantity: number, unit: string): number {
  const measure = measureOf(unit)
  if (!measure) return Math.max(1, Math.ceil(quantity - 0.05))
  if (unit === 'gram' || unit === 'milliliter') return Math.max(1, Math.round(quantity))
  if (measure.base === 'g' || measure.base === 'ml' || quantity < 1 / 8) return Number(quantity.toFixed(3))
  return toFraction(quantity)
}

/**
 * The same amount in another unit. The number stays when they can't be compared, as with cups and cans. `known` has the
 * item's totals, which may say more: 30 ounces of it are 2 cans.
 */
export function convertTo({ quantity, unit = '' }: Amount, wanted: string, known: Total[] = []): Amount {
  if (unit === wanted) return withUnit(quantity, unit)
  const [from, to] = [toTotal({ quantity, unit }), toTotal({ quantity: 1, unit: wanted })]
  const factor = findFactor(from, to, known)
  return withUnit(factor === undefined ? quantity : tidy((from.amount * factor) / to.amount, wanted), wanted)
}

/** The unit that recipes use most for an ingredient, out of UNIT_CHOICES. Things that come in cans are bought in cans. */
export function usualUnit(recipes: { ingredients: RecipeIngredient[] }[], ingredientId: string): string {
  const counts = new Map<string, number>()
  for (const { amount, equivalent } of recipes.flatMap(({ ingredients }) => ingredients.filter((entry) => entry.ingredientId === ingredientId))) {
    if (!amount) continue
    const container = equivalent && toTotal(equivalent).unit
    const unit = container && PACKAGES.has(container) ? container : measureOf(amount.unit ?? '') ? amount.unit! : toTotal(amount).unit
    if (UNIT_CHOICES.includes(unit)) counts.set(unit, (counts.get(unit) ?? 0) + 1)
  }
  return [...counts].sort(([, a], [, b]) => b - a)[0]?.[0] ?? ''
}
