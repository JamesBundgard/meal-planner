import { ingredientKey, type Ingredient, type RecipeIngredient, type Substitution } from './ingredient'
import { isWater, readLine } from './parseLine'
import { withShop } from './shop'
import type { Amount } from './units'

/** Finds ingredients by their name or an alias. */
export class IngredientIndex {
  readonly byId: Map<string, Ingredient>
  private readonly byName = new Map<string, Ingredient>()

  constructor(ingredients: Iterable<Ingredient>) {
    const all = [...ingredients]
    this.byId = new Map(all.map((ingredient) => [ingredient.id, ingredient]))
    // Names go last, so that they win over an alias.
    for (const ingredient of all) for (const alias of ingredient.aliases) this.byName.set(ingredientKey(alias), ingredient)
    for (const ingredient of all) this.byName.set(ingredientKey(ingredient.name), ingredient)
  }

  find(name: string): Ingredient | undefined {
    return this.byName.get(ingredientKey(name))
  }
}

const SIZE = /^(?:extra-large|extra-small|small|medium|large)(?= )/i

/** "small red potatoes" can be listed as red potatoes. The size then belongs to the preparation. */
function withSize(name: string, title: string, preparation: string | undefined): string | undefined {
  const size = SIZE.exec(name)?.[0].toLowerCase()
  if (!size || title.toLowerCase().includes(size)) return preparation
  return [size, preparation].filter(Boolean).join(', ')
}

/** A name can begin or end with a number: a line that is one is no amount. The list also tells "7up" from "3eggs". */
function readWhole(line: string, index: IngredientIndex): { text: string; whole?: Ingredient } {
  const text = line.trim().replace(/\s+/g, ' ')
  const whole = index.find(text)
  if (whole) return { text, whole }
  const apart = text.replace(/^(\d+)(?=\p{L})/u, '$1 ')
  return { text: apart !== text && index.find(nameIn(apart)) ? apart : text }
}

/** Reads what someone looks for, such as "2 cups rice" or "rice 2 cups". */
export function readWanted(line: string, index: IngredientIndex): { name: string; amount?: Amount } {
  const { text, whole } = readWhole(line, index)
  const [read, second] = whole ? [] : readLine(text)
  if (!read?.amount || !read.name || second) return { name: text }
  return { name: read.name, amount: read.amount }
}

/** Reads a typed line. It becomes several entries when it names several ingredients, or forms of one. */
export function readEntries(line: string, index: IngredientIndex): RecipeIngredient[] {
  const { text, whole } = readWhole(line, index)
  if (whole) return [withShop({ text, ingredientId: whole.id, substitutions: [] })]
  return readLine(text).map(({ name, ...parts }) => {
    const found = index.find(name)
    const preparation = found && withSize(name, found.name, parts.preparation)
    return withShop({ ...parts, ...(found && { ingredientId: found.id }), ...(preparation && { preparation }), substitutions: [] })
  })
}

/** Reads what to use instead, such as "5 shallots, sliced (to taste)". */
export function readSubstitution(input: string, index: IngredientIndex): Substitution {
  const [, body = '', note] = /^(.*?)(?:\s*\(([^()]*)\))?$/.exec(input.trim())!
  const text = note && /\d/.test(note) ? input.trim() : body
  const [read] = readLine(text)
  const found = read && index.find(read.name)
  return {
    text,
    ...(found && { ingredientId: found.id }),
    ...(read?.amount && { amount: read.amount }),
    ...(note && text === body && { note }),
  }
}

/** What a line is about, for finding or creating its ingredient. */
export const nameIn = (line: string): string => readLine(line)[0]?.name ?? ''

/** Whether a line should have an ingredient but has none. */
export const isUnmatched = ({ text, ingredientId }: RecipeIngredient): boolean => !ingredientId && !isWater(nameIn(text))

const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim().replace(/\s+/g, ' ')

/** How well a name fits what someone types, 0 being best. Infinity when it doesn't. */
function rank(name: string, search: string): number {
  const own = plain(name)
  if (ingredientKey(name) === ingredientKey(search)) return 0
  // "onions" also finds "Yellow onion".
  const [text, one] = [plain(search), ingredientKey(search)]
  if (own.startsWith(text)) return 1
  if (` ${own}`.includes(` ${text}`)) return 2
  const has = (word: string) => own.includes(word)
  if (text.split(' ').every(has) || (one.length > 2 && one.split(' ').every(has))) return 3
  return Infinity
}

/** The ingredients that fit what someone types, by name or another name, the best ones first. */
export function searchIngredients(ingredients: Ingredient[], search: string): Ingredient[] {
  if (!search.trim()) return []
  return ingredients
    .map((ingredient) => ({ ingredient, place: Math.min(rank(ingredient.name, search), ...ingredient.aliases.map((alias) => rank(alias, search) + 0.5)) }))
    .filter(({ place }) => place < Infinity)
    .sort((a, b) => a.place - b.place || a.ingredient.name.localeCompare(b.ingredient.name))
    .map(({ ingredient }) => ingredient)
}

/** How many letters differ, counting two swapped ones as one. */
function distance(a: string, b: string): number {
  const rows = [Array.from({ length: b.length + 1 }, (_, column) => column)]
  for (let i = 1; i <= a.length; i++) {
    rows[i] = [i]
    for (let j = 1; j <= b.length; j++) {
      const swapped = i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1] ? rows[i - 2]![j - 2]! + 1 : Infinity
      rows[i]![j] = Math.min(rows[i - 1]![j]! + 1, rows[i]![j - 1]! + 1, rows[i - 1]![j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1), swapped)
    }
  }
  return rows[a.length]![b.length]!
}

/** Whether two names are so alike that one is probably a slip of the finger. */
export function isTypo(name: string, other: string): boolean {
  const [a, b] = [ingredientKey(name), ingredientKey(other)]
  const allowed = Math.min(a.length, b.length) < 4 ? 0 : Math.min(a.length, b.length) < 7 ? 1 : 2
  return Math.abs(a.length - b.length) <= allowed && distance(a, b) <= allowed
}

/** The ingredients that someone may have meant by a name that is not in the list, the best ones first. */
export function closeIngredients(ingredients: Ingredient[], name: string): Ingredient[] {
  const alike = ingredients.filter((ingredient) => [ingredient.name, ...ingredient.aliases].some((known) => isTypo(known, name)))
  return [...new Set([...alike, ...searchIngredients(ingredients, name)])].slice(0, 4)
}
