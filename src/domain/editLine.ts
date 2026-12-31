import type { Ingredient, RecipeIngredient, Substitution } from './ingredient'
import { nameIn } from './ingredientIndex'
import { readLine } from './parseLine'
import { plural, singular } from './plural'
import { scaleIngredient } from './scaleLine'
import { withShop } from './shop'
import { formatNumber, PACKAGES, parseAmount, toNumber, type Amount } from './units'

type Measured = Pick<RecipeIngredient, 'amount' | 'equivalent'>

/** "15-ounce can" in its two parts. */
const splitPackage = (unit = ''): [size: string, container: string] | undefined => {
  const container = unit.split(' ').at(-1)!
  return PACKAGES.has(container) && container !== unit ? [unit.slice(0, -container.length - 1), container] : undefined
}

/** The amount that people count in. It is stored as 30 ounces, but people think of 2 cans. */
export const mainAmount = ({ amount, equivalent }: Measured): Amount | undefined => (splitPackage(equivalent?.unit) ? equivalent : amount)

const isSame = (a: Amount | undefined, b: Amount | undefined) =>
  a && b ? (a.unit ?? '') === (b.unit ?? '') && Math.abs(a.quantity - b.quantity) < 0.01 : a === b

/** A number for a line. It only becomes a fraction when that says the same. */
function write(quantity: number): string {
  const text = formatNumber(quantity)
  return Math.abs(toNumber(text) - quantity) < 0.01 ? text : String(Number(quantity.toFixed(3)))
}

function writeAmount({ quantity, unit }: Amount): string {
  const spell = (word: string) => (quantity > 1 ? plural(word) : word)
  const parts = splitPackage(unit)
  return [write(quantity), parts ? `(${parts[0]}) ${spell(parts[1])}` : unit && spell(unit)].filter(Boolean).join(' ')
}

const lowerFirst = (name: string) => name.replace(/^\p{Lu}(?=\p{Ll})/u, (letter) => letter.toLowerCase())

/** A whole new line, for when the old one can't be changed in place. */
function compose(measured: Measured, name: string, preparation: string | undefined): string {
  const main = mainAmount(measured)
  const other = main && main === measured.amount && measured.equivalent
  // "3 cups lime juice" reads better than "lime, juice".
  const [, how, part, more] = (/^(?:lemon|lime|orange)s?$/i.test(name) && /^(?:(\w+) )?(juice|zest)(?:, (.*))?$/.exec(preparation ?? '')) || []
  const fruits = other && !other.unit && `(${write(other.quantity)} ${other.quantity > 1 ? plural(name) : name})`
  const words = [main && writeAmount(main), other && !fruits && `(${writeAmount(other)})`, how, name, part, fruits].filter(Boolean).join(' ')
  return [words, part ? more : preparation].filter(Boolean).join(', ')
}

/** Ways to say another amount, from the one that keeps most of the line. */
function withAmount({ text, ...entry }: RecipeIngredient, wanted: Amount | undefined): string[] {
  const old = mainAmount(entry)
  if (!wanted) return []
  if (!old) return [`${writeAmount(wanted)} ${lowerFirst(text)}`]
  if ((old.unit ?? '') !== (wanted.unit ?? '')) return []
  const read = parseAmount(text)
  // Of a range such as "2-3", people changed the upper end, and now it is one number.
  if (read?.maxAmount !== undefined) return [`${write(wanted.quantity)} ${read.afterNumber}`]
  return old.quantity > 0 ? [scaleIngredient(text, wanted.quantity / old.quantity)] : []
}

function withName(text: string, old: string, name: string): string | undefined {
  const at = old ? text.toLowerCase().indexOf(old.toLowerCase()) : -1
  return at < 0 ? undefined : text.slice(0, at) + name + text.slice(at + old.length)
}

function withPreparation(text: string, old: string | undefined, preparation: string | undefined): string | undefined {
  if (!old) return `${text}, ${preparation}`
  const at = text.lastIndexOf(old)
  if (at < 0) return undefined
  if (preparation) return text.slice(0, at) + preparation + text.slice(at + old.length)
  return text.slice(0, at).replace(/[\s,;]+$/, '') + text.slice(at + old.length)
}

export interface LineChange {
  amount: Amount | undefined
  /** The name for the line, when it gets another one. */
  name?: string
  ingredient: Ingredient | undefined
  preparation: string | undefined
  substitutions: Substitution[]
}

/**
 * A line after someone changed its parts. The text follows, and keeps what the change doesn't touch, because recipes show
 * the text. Without a change it is exactly the same line.
 */
export function changeLine(entry: RecipeIngredient, { amount, name, ingredient, preparation, substitutions }: LineChange): RecipeIngredient {
  const hasNewAmount = !isSame(mainAmount(entry), amount)
  const oldName = nameIn(entry.text)
  const counts = amount && !amount.unit
  const spelled = name && (amount ? lowerFirst(counts ? (amount.quantity > 1 ? plural(name) : singular(name)) : name) : name)
  const isRight = (text: string, wantedName: string) => {
    const [read, second] = readLine(text)
    return read && !second && isSame(mainAmount(read), amount) && read.name.toLowerCase() === wantedName.toLowerCase()
  }

  let text = entry.text
  let measured: Measured = { amount: entry.amount, equivalent: entry.equivalent }
  if (hasNewAmount) {
    const old = mainAmount(entry)
    const factor = amount && old && old.quantity > 0 && (old.unit ?? '') === (amount.unit ?? '') && amount.quantity / old.quantity
    const scale = (part?: Amount) => part && factor && { ...part, quantity: Number((part.quantity * factor).toFixed(4)) }
    measured = { amount: (factor && scale(entry.amount)) || amount, equivalent: scale(entry.equivalent) || undefined }
    // The singular may have become a plural.
    const kept = withAmount(entry, amount).find((line) => [oldName, plural(oldName), singular(oldName)].some((known) => isRight(line, known)))
    text = kept ?? compose(measured, amount ? lowerFirst(oldName) : oldName, entry.preparation)
    const [read] = readLine(text)
    if (read && isSame(mainAmount(read), amount)) measured = { amount: read.amount, equivalent: read.equivalent }
  }
  if (spelled) text = withName(text, nameIn(text), spelled) ?? compose(measured, spelled, entry.preparation)
  if (preparation !== entry.preparation) text = withPreparation(text, entry.preparation, preparation) ?? compose(measured, nameIn(text), preparation)

  const { shop: _, ingredientId: __, amount: ___, equivalent: ____, preparation: _____, ...rest } = entry
  if (text === entry.text && ingredient?.id === entry.ingredientId) return { ...entry, substitutions }
  return withShop({
    ...rest,
    text: text.trim(),
    ...(ingredient && { ingredientId: ingredient.id }),
    ...(measured.amount && { amount: measured.amount }),
    ...(measured.amount && measured.equivalent && { equivalent: measured.equivalent }),
    ...(preparation && { preparation }),
    substitutions,
  })
}
