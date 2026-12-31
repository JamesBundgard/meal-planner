import { plural, singular } from '../domain/plural'
import { toAmount, toChosen } from '../domain/chosenAmount'
import { mainAmount } from '../domain/editLine'
import type { RecipeIngredient } from '../domain/ingredient'
import { EXTRA, TIMES, toBuy, type Measured, type Total } from '../domain/totals'
import { formatNumber, measureOf, parseAmount, toFraction, type Amount } from '../domain/units'

/** An amount in words, such as "1½ cups". */
export const amountText = ({ quantity, unit }: Amount): string =>
  [formatNumber(quantity), unit && (quantity > 1 ? plural(unit) : unit)].filter(Boolean).join(' ')

/** A number that someone may have typed, so it keeps its decimals. */
export function formatQuantity(value: number): string {
  const text = formatNumber(value)
  return /^[\d.]+$/.test(text) ? String(Number(value.toFixed(2))) : text
}

/** A unit as a list shows it, such as "tbsp". Units for counting have no short form. */
export const shortUnit = (unit: string): string => (unit === 'fluid ounce' ? 'fl oz' : (measureOf(unit)?.short ?? unit))

/** The item's name in the singular or plural that suits how many are needed. */
export function nameFor({ name, amounts }: { name: string; amounts: Total[] }): string {
  if (!amounts.some((amount) => amount.unit === '')) return name
  const single = amounts.every((amount) => amount.unit === '' && toBuy(amount) <= 1) && amounts.length === 1
  return single ? singular(name) : plural(name)
}

/** The amount of a recipe's line for a list, such as "2 (15-ounce) cans" or "2–3". Empty for "salt". */
export function lineAmount({ text, ...entry }: RecipeIngredient): string {
  const amount = mainAmount(entry)
  if (!amount) return /^(?:a )?pinch\b/i.test(text) ? 'pinch' : ''
  const shown = formatAmounts([toChosen(amount)]).replace(/^(\S+) (\d\S*[ -]\S+) /, '$1 ($2) ')
  const read = parseAmount(text)
  return read?.maxAmount === amount.quantity ? `${formatNumber(read.amount)}–${shown}` : shown
}

/** With `exact`, an amount is not rounded up to what can be bought. */
function formatAmount(amount: Total, exact = false): string {
  const { unit, size, shownIn } = amount
  if (unit === EXTRA) return 'extra'
  const { quantity: value, unit: name = '' } = toAmount(amount, exact)
  if (unit === TIMES) return `× ${formatNumber(value)}`
  const number = shownIn === undefined ? formatNumber(value) : formatQuantity(value)
  if (measureOf(name)) return `${number} ${shortUnit(name)}${name === 'cup' && value > 1.001 ? 's' : ''}`
  if (shownIn !== undefined) return [number, name && (value > 1 ? plural(name) : name)].filter(Boolean).join(' ')
  const sizeText = size && (/\d|[¼½¾⅓⅔⅛⅜⅝⅞]/.test(size) ? `(${size})` : size)
  return [number, sizeText, unit && (value > 1 ? plural(unit) : unit)].filter(Boolean).join(' ')
}

/** Amounts as text, such as "1 lb + 2 large". Empty when no amount is known. With `exact`, nothing is rounded up. */
export function formatAmounts(amounts: Total[], exact = false): string {
  const known = amounts.filter(({ unit, amount }) => unit !== EXTRA && !(unit === TIMES && Math.abs(amount - 1) < 0.01))
  const extra = known.length ? amounts.filter(({ unit }) => unit === EXTRA) : []
  return [...known, ...extra].map((amount) => formatAmount(amount, exact)).join(' + ')
}

const roundTo = (value: number, step: number) => Math.max(step, Math.round(value / step) * step)
const decimal = (value: number) => String(Number(value.toFixed(2)))

function toGrams(ounces: number): string {
  const grams = ounces * 28.3495
  if (grams >= 1000) return `${decimal(roundTo(grams / 1000, 0.05))} kg`
  return `${roundTo(grams, grams < 50 ? 1 : 5)} g`
}

function toMillilitres(teaspoons: number): string {
  const millilitres = teaspoons * 4.92892
  if (millilitres >= 1000) return `${decimal(roundTo(millilitres / 1000, 0.05))} l`
  return `${decimal(roundTo(millilitres, millilitres < 10 ? 0.5 : millilitres < 50 ? 2.5 : millilitres < 100 ? 5 : 10))} ml`
}

function toOunces(grams: number): string {
  const ounces = grams / 28.3495
  if (ounces >= 16) return `${decimal(roundTo(ounces / 16, 0.1))} lb`
  return ounces < 1 ? `${decimal(roundTo(ounces, 0.1))} oz` : `${formatNumber(roundTo(ounces, 0.25))} oz`
}

function toCups(millilitres: number): string {
  const teaspoons = millilitres / 4.92892
  if (teaspoons < 2.9) return `${formatNumber(roundTo(teaspoons, 0.25))} tsp`
  if (teaspoons < 11.9) return `${formatNumber(roundTo(teaspoons / 3, 0.5))} tbsp`
  const cups = teaspoons < 47 ? toFraction(teaspoons / 48) : roundTo(teaspoons / 48, 0.25)
  return `${formatNumber(cups)} ${cups > 1 ? 'cups' : 'cup'}`
}

const CONVERT: Record<string, [system: Equivalent['system'], convert: (value: number) => string]> = {
  oz: ['metric', toGrams], tsp: ['metric', toMillilitres], g: ['imperial', toOunces], ml: ['imperial', toCups],
}

export interface Equivalent {
  system: 'metric' | 'imperial'
  /** The amount as the list shows it. */
  from: string
  to: string
}

/**
 * Amounts in the other system. Those that have none, such as "3 cloves", are left out, unless their weight is known.
 * Volume never becomes weight.
 */
export function convertAmounts(amounts: Total[]): Equivalent[] {
  return amounts.flatMap((amount) => {
    const from = formatAmount(amount)
    const measured: Measured = CONVERT[amount.unit] ? amount : amount.equivalents?.length === 1 ? amount.equivalents[0]! : amount
    const measure = CONVERT[measured.unit]
    return measure && measured.amount > 0 ? { system: measure[0], from, to: measure[1](measured.amount) } : []
  })
}

/** The same amounts in another way, as recipes give them: "30 oz" is "2 (15-ounce) cans". */
export const otherAmounts = (amounts: Total[]): { from: string; to: string }[] =>
  amounts.flatMap((amount) => (amount.equivalents?.length ? { from: formatAmount(amount), to: formatAmounts(amount.equivalents) } : []))
