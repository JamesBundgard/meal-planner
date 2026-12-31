import * as v from 'valibot'
import type { Ingredient } from './ingredient'
import { nameIn, type IngredientIndex } from './ingredientIndex'
import { choiceKey, ItemKeySchema, keyText, typedKey, type ItemKey } from './itemKey'
import type { Meal } from './meal'
import { readNeeds, type Need } from './needs'
import { readLine } from './parseLine'
import type { Recipe } from './recipe'
import { scaleIngredient } from './scaleLine'
import { isUsualStaple, SECTIONS, usualSection, type Section } from './sections'
import { addAmounts, MeasuredSchema, needsMore, toTotal, type Measured, type Total } from './totals'

/*
 * Only decisions are stored: what was bought, what was typed, and choices for items without an ingredient. The list
 * itself is calculated from those and the meals whenever it is read, so it can't be out of date.
 */

/** An item that someone typed. */
export const TypedItemSchema = v.object({
  id: v.pipe(v.string(), v.minLength(1)),
  text: v.pipe(v.string(), v.minLength(1)),
  checked: v.boolean(),
  createdAt: v.number(),
})
export type TypedItem = v.InferOutput<typeof TypedItemSchema>

/** What someone ticked in a week. */
export const PurchaseSchema = v.object({
  key: ItemKeySchema,
  /** What was needed at that time. The tick shows for as long as this is enough, also after changes back and forth. */
  bought: v.array(MeasuredSchema),
  /** Taken off the list. It stays off for as long as the tick shows. */
  removed: v.optional(v.boolean()),
})
export type Purchase = v.InferOutput<typeof PurchaseSchema>
/** `week` is the first day of it. */
export type WeekPurchase = Purchase & { week: string }

/** Someone's own choices for an item without an ingredient. They overrule the usual ones. */
export const ItemChoiceSchema = v.object({
  /** See choiceKey. */
  key: v.pipe(v.string(), v.minLength(1)),
  isStaple: v.optional(v.boolean()),
  section: v.optional(v.picklist(SECTIONS.map(({ id }) => id))),
})
export type ItemChoice = v.InferOutput<typeof ItemChoiceSchema>

/** What one recipe needs of an item, over all its meals of the week. */
export interface Use {
  /** The recipe's name. */
  recipe: string
  /** Missing when the recipe was deleted. */
  recipeId?: string
  /** Planned servings as a share of the recipe's own. */
  factor: number
  amounts: Total[]
}

export interface WeekNeed extends Omit<Need, 'notes'> {
  uses: Use[]
  /** Worth knowing in the shop, such as "small", with the recipe that says so. */
  notes: { text: string; recipe: string }[]
}

type ById<T> = ReadonlyMap<string, T>

/** Adds up what a week's meals need, by keyText. A meal without a recipe needs nothing. */
export function collectNeeds(meals: Meal[], recipes: ById<Recipe>, index: IngredientIndex): Map<string, WeekNeed> {
  const needs = new Map<string, WeekNeed>()
  const factors = new Map<string, number>()

  function add(need: Need, factor: number, recipe: string, recipeId?: string) {
    const id = keyText(need.key)
    const target = needs.get(id) ?? { key: need.key, name: need.name, amounts: [], uses: [], notes: [] }
    needs.set(id, target)
    addAmounts(target.amounts, need.amounts, factor)
    // Two recipes can share a name. One that was deleted only has its name left.
    let use = target.uses.find((other) => (recipeId ? other.recipeId === recipeId : !other.recipeId && other.recipe === recipe))
    if (!use) target.uses.push((use = { recipe, recipeId, factor, amounts: [] }))
    addAmounts(use.amounts, need.amounts, factor)
    for (const text of need.notes) {
      if (!target.notes.some((note) => note.text === text && note.recipe === recipe)) target.notes.push({ text, recipe })
    }
  }

  for (const meal of meals) {
    if (meal.kind !== 'recipe') continue
    const recipe = recipes.get(meal.recipeId)
    if (recipe) {
      const factor = meal.servings / recipe.servings
      factors.set(recipe.id, (factors.get(recipe.id) ?? 0) + factor)
      for (const need of readNeeds(recipe.ingredients, index)) add(need, factor, recipe.name, recipe.id)
    }
    else add({ key: { kind: 'missing', recipeId: meal.recipeId }, name: 'Ingredients of a deleted recipe', amounts: [], notes: [] }, 1, meal.name)
  }
  for (const { uses } of needs.values()) for (const use of uses) use.factor = factors.get(use.recipeId ?? '') ?? 1
  return needs
}

export interface ItemRules {
  isStaple: (key: ItemKey) => boolean
  sectionOf: (key: ItemKey) => Section
}

/** What applies to each item: what its ingredient says, or else a choice for it, or else a guess. */
export function readRules(choices: ItemChoice[], index: IngredientIndex): ItemRules {
  const byKey = new Map(choices.map((choice) => [choice.key, choice]))
  const ingredientOf = (key: ItemKey): Ingredient | undefined => (key.kind === 'ingredient' ? index.byId.get(key.id) : undefined)
  return {
    isStaple: (key) =>
      ingredientOf(key)?.isStaple ?? byKey.get(choiceKey(key))?.isStaple ?? (key.kind === 'typed' && isUsualStaple(nameIn(key.text))),
    sectionOf: (key) => {
      const known = ingredientOf(key)?.section ?? byKey.get(choiceKey(key))?.section
      if (known || key.kind !== 'typed') return known ?? 'other'
      const [read] = readLine(key.text)
      const units = [read?.amount, read?.equivalent].flatMap((amount) => (amount ? toTotal(amount).unit : []))
      return usualSection(read?.name ?? key.text, units.some((unit) => unit === 'can' || unit === 'jar'))
    },
  }
}

/** What an item is, for its section and staple choice. */
export const keyOfTyped = ({ text }: TypedItem, index: IngredientIndex): ItemKey => {
  const ingredient = index.find(nameIn(text))
  return ingredient ? { kind: 'ingredient', id: ingredient.id } : typedKey(text)
}

export interface ListItem {
  key: ItemKey
  name: string
  amounts: Total[]
  isChecked: boolean
  isStaple: boolean
  section: Section
}

/** An item is ticked while no more is needed than was bought. Staples have no amount, so they always keep their tick. */
export const isEnough = (purchase: Purchase | undefined, { key, amounts }: Pick<WeekNeed, 'key' | 'amounts'>, { isStaple }: ItemRules): boolean =>
  purchase !== undefined && (isStaple(key) || !needsMore(purchase.bought, amounts))

/** A week's list by name, and how many ticked items were taken off it. What was bought but is not needed is left out. */
export function buildList(needs: ReadonlyMap<string, WeekNeed>, purchases: Purchase[], rules: ItemRules): { items: ListItem[]; removed: number } {
  const byKey = new Map(purchases.map((purchase) => [keyText(purchase.key), purchase]))
  const items: ListItem[] = []
  let removed = 0
  for (const [id, need] of needs) {
    const purchase = byKey.get(id)
    const isChecked = isEnough(purchase, need, rules)
    if (isChecked && purchase?.removed) removed++
    else items.push({ key: need.key, name: need.name, amounts: need.amounts, isChecked, isStaple: rules.isStaple(need.key), section: rules.sectionOf(need.key) })
  }
  return { items: items.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })), removed }
}

/** Amounts as they are stored for what was bought. */
export const toBought = (amounts: Total[]): Measured[] => amounts.map(({ equivalents: _, ...amount }) => amount)

/**
 * Joins what was bought of items that turned out to be the same. `parts` has undefined for those that were needed but
 * not bought: then the whole does not count as bought.
 */
export function joinPurchases(parts: (Purchase | undefined)[], key: ItemKey): Purchase | undefined {
  const known = parts.filter((part) => part !== undefined)
  if (!known.length || known.length < parts.length) return undefined
  const bought: Total[] = []
  for (const part of known) addAmounts(bought, part.bought, 1)
  return { key, bought, ...(known.every(({ removed }) => removed) && { removed: true }) }
}

export interface ItemDetails {
  /** `servings` are the planned ones. A recipe that was deleted has no id and no servings. */
  uses: { recipe: string; recipeId?: string; servings?: number; amounts: Total[] }[]
  substitutions: { text: string; recipe: string }[]
  notes: { text: string; recipe: string }[]
}

/** What is behind an item. */
export function detailsOf({ key, uses, notes }: WeekNeed, recipes: ById<Recipe>): ItemDetails {
  const details: ItemDetails = { uses: [], substitutions: [], notes }
  const isIt = ({ ingredientId, text }: Recipe['ingredients'][number]) =>
    keyText(ingredientId ? { kind: 'ingredient', id: ingredientId } : typedKey(text)) === keyText(key)
  for (const { recipe: name, recipeId, factor, amounts } of uses) {
    const recipe = recipes.get(recipeId ?? '')
    details.uses.push({ recipe: name, recipeId, servings: recipe && recipe.servings * factor, amounts })
    const swaps = (recipe?.ingredients ?? [])
      .filter(isIt)
      .flatMap(({ substitutions }) => substitutions)
      .map(({ text, note }) => scaleIngredient(text, factor) + (note ? ` (${note})` : ''))
    for (const text of new Set(swaps)) {
      if (!details.substitutions.some((swap) => swap.text === text && swap.recipe === name)) details.substitutions.push({ text, recipe: name })
    }
  }
  return details
}
