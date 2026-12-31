import { ingredientKey, type Ingredient, type RecipeIngredient, type Substitution } from './ingredient'
import { isWater, readLine } from './parseLine'
import { withShop } from './shop'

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

/** Reads a typed line. It becomes several entries when it names several ingredients, or forms of one. */
export function readEntries(line: string, index: IngredientIndex): RecipeIngredient[] {
  return readLine(line).map(({ name, ...parts }) => {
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
