import * as v from 'valibot'
import { plural } from './plural'

/** How much, in a unit spelled in full and in the singular, such as "cup" or "large head". Counted things have no unit. */
export const AmountSchema = v.object({
  quantity: v.pipe(v.number(), v.minValue(0)),
  unit: v.optional(v.string()),
})
export type Amount = v.InferOutput<typeof AmountSchema>

/** The units that measures add up in: teaspoons for all volumes but metric ones, and ounces for weights. */
export const BASE_UNITS = ['tsp', 'oz', 'g', 'ml'] as const
export type BaseUnit = (typeof BASE_UNITS)[number]

interface Measure {
  short: string
  base: BaseUnit
  /** How many of the base unit it is. */
  factor: number
  /** Other spellings than the name, its plural and the short one. */
  words?: string[]
}

/** Every unit of volume and weight, by its name. */
const MEASURES: Record<string, Measure> = {
  teaspoon: { short: 'tsp', base: 'tsp', factor: 1 },
  tablespoon: { short: 'tbsp', base: 'tsp', factor: 3 },
  cup: { short: 'cup', base: 'tsp', factor: 48 },
  // Fluid ounces are a volume, so they add up with cups.
  'fluid ounce': { short: 'floz', base: 'tsp', factor: 6 },
  ounce: { short: 'oz', base: 'oz', factor: 1 },
  pound: { short: 'lb', base: 'oz', factor: 16, words: ['lbs'] },
  gram: { short: 'g', base: 'g', factor: 1 },
  kilogram: { short: 'kg', base: 'g', factor: 1000 },
  milliliter: { short: 'ml', base: 'ml', factor: 1, words: ['millilitre', 'millilitres'] },
  liter: { short: 'l', base: 'ml', factor: 1000, words: ['litre', 'litres'] },
}

/** Units for what is counted. */
export const COUNTED = [
  'clove', 'can', 'pinch', 'slice', 'bunch', 'package', 'head', 'sheet', 'leaf', 'stalk', 'sprig', 'ear', 'loaf', 'rib',
  'strip', 'jar', 'bag', 'box', 'bottle', 'stick', 'handful', 'dash',
] as const
export type CountedUnit = (typeof COUNTED)[number]

/** Two of these hold a total weight or volume, which adds up with other sizes. */
export const PACKAGES: ReadonlySet<string> = new Set<CountedUnit>(['can', 'jar', 'bag', 'box', 'bottle', 'package'])

/** Counted units that are units wherever they follow a number. The others can also be a part of a name, as in "1 head lettuce". */
const PLAIN_COUNTED: CountedUnit[] = ['clove', 'can', 'pinch', 'slice', 'bunch', 'package']

const NAME_BY_WORD = new Map<string, string>([
  ...Object.entries(MEASURES).flatMap(([name, { short, words = [] }]) => [name, plural(name), short, ...words].map((word): [string, string] => [word, name])),
  ...PLAIN_COUNTED.flatMap((name): [string, string][] => [[name, name], [plural(name), name]]),
  ['pkg', 'package'],
])

/** The name of a unit, such as "cup" for "cups" and "tablespoon" for "tbsp". Undefined for other words. */
export const unitNamed = (word: string): string | undefined => NAME_BY_WORD.get(word.toLowerCase())

export const measureOf = (unit: string): Measure | undefined => MEASURES[NAME_BY_WORD.get(unit) ?? '']

/** Whether a unit is written short. Such a word has no plural. */
export const isShortUnit = (word: string): boolean => {
  const short = word.toLowerCase()
  return short === 'lbs' || short === 'pkg' || (short !== 'cup' && MEASURES[unitNamed(short) ?? '']?.short === short)
}

const FRACTIONS: Record<string, number> = {
  '¼': 1 / 4, '½': 1 / 2, '¾': 3 / 4, '⅓': 1 / 3, '⅔': 2 / 3,
  '⅛': 1 / 8, '⅜': 3 / 8, '⅝': 5 / 8, '⅞': 7 / 8,
}

const GLYPHS = Object.keys(FRACTIONS).join('')
/** Matches a number as people type it, such as "2", "0,5", "1/2", "1½" or "1 1/2". */
export const NUMBER = `\\d+\\s+\\d+/\\d+|\\d+/\\d+|\\d+\\s*[${GLYPHS}]|[${GLYPHS}]|\\d+(?:[.,]\\d+)?`
/** "00 flour" is a name. */
const START = new RegExp(`^(?!0\\d)(${NUMBER})(?:\\s*(?:-|–|to\\s)\\s*(${NUMBER}))?(?![\\d/-])\\s*(.*)$`, 'i')

export function toNumber(text: string): number {
  const glyph = text.at(-1) ?? ''
  if (glyph in FRACTIONS) return Number(text.slice(0, -1).trim() || 0) + FRACTIONS[glyph]!
  return text
    .split(/\s+/)
    .map((part) => {
      const [top, bottom] = part.replace(',', '.').split('/')
      return bottom ? Number(top) / Number(bottom) : Number(top)
    })
    .reduce((sum, part) => sum + part, 0)
}

export interface ParsedAmount {
  amount: number
  /** Upper end of a range such as "2-3 onions". */
  maxAmount?: number
  /** A unit's name, such as "cup" for "cups". */
  unit?: string
  /** The unit as it is typed. */
  word?: string
  /** All after the numbers, with the unit. */
  afterNumber: string
  /** What the amount is of. */
  rest: string
}

/** Reads the amount that a text starts with: "2 cups rice" is 2 cups of rice. Undefined when it starts with none. */
export function parseAmount(input: string): ParsedAmount | undefined {
  const [, first, second, afterNumber = ''] = START.exec(input.trim()) ?? []
  if (first === undefined) return undefined
  const amount = toNumber(first)
  const maxAmount = second === undefined ? undefined : toNumber(second)
  if (!Number.isFinite(amount) || (maxAmount !== undefined && !Number.isFinite(maxAmount))) return undefined
  const [, word = '', rest = ''] = /^([a-z]+)(?:\.?\s+(?:of\s+)?(.*)|\.?)$/i.exec(afterNumber) ?? []
  const unit = unitNamed(word)
  // Brands begin like this, such as "7up".
  if (!unit && /^\d+\p{L}/u.test(input.trim())) return undefined
  return { amount, maxAmount, afterNumber, ...(unit ? { unit, word, rest } : { rest: afterNumber }) }
}

export function formatNumber(value: number): string {
  const whole = Math.floor(value)
  const glyph = Object.entries(FRACTIONS).find(([, fraction]) => Math.abs(value - whole - fraction) < 0.01)?.[0]
  if (glyph) return `${whole || ''}${glyph}`
  return String(Number(value.toFixed(value < 10 ? 2 : 0)))
}

/** The nearest eighth or third, so that amounts read as in a recipe. */
export function toFraction(value: number): number {
  const [eighth, third] = [Math.max(1, Math.round(value * 8)) / 8, Math.round(value * 3) / 3]
  return Math.abs(third - value) < Math.abs(eighth - value) ? third : eighth
}

const isClean = (number: number, parts: number) => Math.abs(number * parts - Math.round(number * parts)) < 0.01

/**
 * Teaspoons in the unit that reads best: spoons for a little, cups from a quarter cup, unless that would be an odd part
 * of one. An odd amount is rounded up for shopping, or with `exact` to the nearest fraction.
 */
export function pickVolume(value: number, exact: boolean): { value: number; unit: 'teaspoon' | 'tablespoon' | 'cup' } {
  const round = (number: number, parts: number) => (exact ? toFraction(number) : Math.ceil(number * parts) / parts)
  if (value < 2.99 || (value < 11.9 && !isClean(value / 3, 2))) {
    return { value: isClean(value, 8) || isClean(value, 3) ? value : round(value, 8), unit: 'teaspoon' }
  }
  const cups = value / 48
  const clean = isClean(cups, 4) || isClean(cups, 3)
  if (cups < 0.249 || (cups < 1 && !clean)) {
    const spoons = value / 3
    return { value: isClean(spoons, 2) ? spoons : round(spoons, 1), unit: 'tablespoon' }
  }
  return { value: clean ? cups : round(cups, 4), unit: 'cup' }
}
