import { plural, singular } from './plural'
import { COUNTED, formatNumber, isShortUnit, measureOf, NUMBER, parseAmount, pickVolume, toFraction, toNumber, unitNamed } from './units'

const isClose = (a: number, b: number) => Math.abs(a - b) < 0.01
/** Whether a cook can measure it as it is, such as ¾ or 1⅔. */
const isFraction = (value: number) => isClose(value * 8, Math.round(value * 8)) || isClose(value * 3, Math.round(value * 3))
const spell = (value: number) => formatNumber(isFraction(value) ? value : toFraction(value))

/** Spells a typed unit for an amount, so "cup" becomes "cups" for 2. Abbreviations such as "tbsp" never change. */
function unitFor(word: string, amount: number): string {
  if (isShortUnit(word)) return word
  return amount > 1.001 ? plural(singular(word)) : singular(word)
}

/** An amount in the unit that suits it, by the rules of the shopping list: a quarter of ¼ cup is 1 tablespoon. */
function measure(amount: number, word: string): { amount: number; text: string; word: string } {
  const unit = unitNamed(word)!
  const { base, factor = 1 } = measureOf(unit) ?? {}
  let picked: { value: number; unit: string } = { value: amount, unit }
  // 2¼ tablespoons and 1⅞ pounds read better than 6¾ teaspoons and 30 ounces.
  const isKept =
    (unit === 'tablespoon' && amount > 1.001 && amount < 4 && isClose(amount * 4, Math.round(amount * 4))) || (unit === 'pound' && amount > 0.999 && isFraction(amount))
  if (base === 'tsp' && !isKept) {
    // Less than the smallest spoon.
    if (amount * factor < 0.09) return { amount, text: 'Pinch', word: '' }
    picked = pickVolume(amount * factor, true)
  } else if (base === 'oz' && !isKept) {
    const pounds = (amount * factor) / 16
    picked = pounds > 0.999 && isClose(pounds * 4, Math.round(pounds * 4)) ? { value: pounds, unit: 'pound' } : { value: amount * factor, unit: 'ounce' }
  }
  const name = picked.unit === unit ? word : isShortUnit(word) ? measureOf(picked.unit)!.short : picked.unit
  const isMetric = base === 'g' || base === 'ml'
  return { amount: picked.value, text: isMetric ? formatNumber(picked.value) : spell(picked.value), word: unitFor(name, picked.value) }
}

const SIZE = '(?:(?:extra-|extra )?(?:large|small)|medium|thin|thick)'
const HOLDERS = [...COUNTED, 'piece', 'wedge', 'block', 'bulb', 'cube', 'ball', 'fillet', 'recipe', 'container', 'packet', 'envelope', 'rack']
const HOLDER = new RegExp(`^((?:\\([^()]*\\)\\s*)?(?:${SIZE}\\s+)?)(${HOLDERS.flatMap((word) => [plural(word), word]).join('|')})(?=\\s+(?!(?:steaks?|roasts?)\\b)[a-z])`, 'i')
/** The words that name a counted thing. What comes after them says more about it. */
const THING = /^((?:\([^()]*\)\s*)?)([^,;()–—]*?)(?=\s*(?:[,;()–—]|$|\s(?:plus|or|for|with|in|from|cut|per|and|to|as)\s))/i

/** Puts what is counted in the singular or plural, when the new amount asks for the other one. */
function count(text: string, before: number, after: number): string {
  if (before > 1.001 === after > 1.001 || /^(?:fl|plus\b)/i.test(text)) return text
  const change = (words: string) => words.replace(/[\p{L}-]+$/u, (word) => (after > 1.001 ? plural(word) : singular(word)))
  if (HOLDER.test(text)) return text.replace(HOLDER, (_, start: string, word: string) => start + change(word))
  return text.replace(THING, (_, start: string, words: string) => start + change(words))
}

const LATER_AMOUNT = new RegExp(`(?<![\\d/.,-])(${NUMBER})(\\s+)([a-z]+)`, 'gi')

/**
 * Scales amounts after the first, as in "5 ounces (5 cups) arugula" or "zest plus 2 tablespoons juice".
 * Sizes stay as they are: "½ inch thick", and "4 (6-8 oz) fillets" or "4 zucchini (8 ounces each)".
 */
function scaleLater(text: string, factor: number, startsWithSize: boolean): string {
  return text.replace(LATER_AMOUNT, (found, number: string, space: string, word: string, offset: number) => {
    const before = text.slice(0, offset)
    const open = before.lastIndexOf('(')
    const inParens = open > before.lastIndexOf(')')
    if (inParens) {
      const close = text.indexOf(')', offset)
      const group = text.slice(open, close < 0 ? undefined : close)
      if ((startsWithSize && open === 0) || /\beach\b/i.test(group)) return found
    }
    const isUnit = unitNamed(word) !== undefined
    const isCounted = /^(lemon|lime|orange|bun)s?$/i.test(word)
    if (!isUnit && !isCounted && !/\bplus\s+$/i.test(before)) return found
    const amount = toNumber(number) * factor
    if (!isUnit) return spell(amount) + space + (isCounted ? unitFor(word, amount) : word)
    const scaled = measure(amount, word)
    return scaled.word ? scaled.text + space + scaled.word : scaled.text.toLowerCase()
  })
}

const SUM = new RegExp(`^(${NUMBER})(?:\\s+([a-z]+))?\\s+plus\\s+(${NUMBER})\\s+([a-z]+)\\b`, 'i')

/** "⅛ plus ¼ teaspoon" becomes one amount when its parts can't be measured apart, or end up in one unit. */
function scaleSum(text: string, factor: number): string | undefined {
  const [found, first, typed, second, word] = SUM.exec(text) ?? []
  if (!found) return undefined
  const [a, b] = [measureOf((typed ?? word!).toLowerCase()), measureOf(word!.toLowerCase())]
  if (a?.base !== 'tsp' || b?.base !== 'tsp') return undefined
  const amounts = [toNumber(first!) * factor, toNumber(second!) * factor] as const
  const parts = [measure(amounts[0], typed ?? word!), measure(amounts[1], word!)] as const
  if (!typed && amounts.every(isFraction)) return undefined
  if (typed && singular(parts[0].word) !== singular(parts[1].word)) return undefined
  const sum = measure((amounts[0] * a.factor + amounts[1] * b.factor) / b.factor, word!)
  return [sum.text, sum.word].filter(Boolean).join(' ') + scaleLater(text.slice(found.length), factor, false)
}

/** The ingredient line for a different number of servings. A factor of 1 keeps the text exactly as typed. */
export function scaleIngredient(line: string, factor: number): string {
  const text = line.trim()
  if (factor === 1) return line
  const parsed = parseAmount(text)
  if (!parsed) return scaleLater(text, factor, false).replace(/^(pinch) plus pinch\b/i, '$1')
  const sum = scaleSum(text, factor)
  if (sum) return sum
  const { amount, maxAmount, word, afterNumber } = parsed
  const most = maxAmount ?? amount
  const later = scaleLater(word ? afterNumber.slice(word.length) : afterNumber, factor, !word)
  if (maxAmount !== undefined) {
    const range = `${spell(amount * factor)}-${spell(maxAmount * factor)}`
    return `${range} ${word ? unitFor(word, maxAmount * factor) + later : count(later, most, most * factor)}`
  }
  if (!word) return `${spell(amount * factor)} ${count(later, most, most * factor)}`
  const scaled = measure(amount * factor, word)
  return [scaled.text, scaled.word].filter(Boolean).join(' ') + later
}
