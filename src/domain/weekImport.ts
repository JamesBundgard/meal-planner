import { weekStart } from './dates'
import { IngredientIndex } from './ingredientIndex'
import { keyText, type ItemKey } from './itemKey'
import type { Library, Week } from './libraryFile'
import { byWeek, contentKey, inOrder, type Meal } from './meal'
import { nameKey } from './names'
import type { Recipe } from './recipe'
import { collectNeeds, isEnough, joinPurchases, readRules, withOwnAmounts, type ItemChoice, type Purchase, type TypedItem, type WeekOwnAmount, type WeekPurchase } from './shoppingList'
import { toText } from './toText'

/** A week that is different here and in a file. */
export interface WeekConflict {
  start: string
  own: WeekSize
  file: WeekSize
}
interface WeekSize {
  meals: number
  ticked: number
}

/** Replace these weeks, which someone has seen, or keep the own ones. New weeks are added either way. */
export type WeekDecision = WeekConflict[] | 'keep'

/** How the recipes and ingredients of a file are called here. */
export interface OwnIds {
  recipe: (id: string) => { id: string; name?: string }
  ingredient: (id: string) => string
}

/** Nobody chose anything in such a week. */
const isEmpty = ({ meals, purchases }: Week) => !meals.length && !purchases.length

/** All weeks that have something, the first one first. */
export function toWeeks(meals: Meal[], purchases: WeekPurchase[], ownAmounts: WeekOwnAmount[]): Week[] {
  const mealsOf = byWeek([...meals].sort(inOrder))
  const starts = [...new Set([...mealsOf.keys(), ...purchases.map(({ week }) => week)])].sort()
  return starts.map((start) => {
    const own = ownAmounts.filter(({ week }) => week === start).map(({ key, amounts }) => ({ key, amounts }))
    return {
      start,
      meals: mealsOf.get(start) ?? [],
      purchases: purchases.filter(({ week }) => week === start).map(({ week: _, ...purchase }) => purchase),
      ...(own.length && { ownAmounts: own }),
    }
  })
}

/** What people chose in a week, as text. */
function choicesOf({ meals, purchases, ownAmounts = [] }: Week): string {
  return toText([
    // The order of other meals counts, but not the numbers that make it.
    [...meals].sort(inOrder).map((meal) => [meal.date, meal.slot, contentKey(meal)]),
    purchases.map(({ key, bought, removed }) => toText([keyText(key), Boolean(removed), bought])).sort(),
    ownAmounts.map(({ key, amounts }) => toText([keyText(key), amounts])).sort(),
  ])
}

/** What is needed to work out the lists of weeks. */
interface Kitchen {
  recipes: ReadonlyMap<string, Recipe>
  index: IngredientIndex
  choices: ItemChoice[]
}

export const toKitchen = ({ recipes, ingredients, choices = [] }: Pick<Library, 'recipes' | 'ingredients' | 'choices'>): Kitchen =>
  ({ recipes: new Map(recipes.map((recipe) => [recipe.id, recipe])), index: new IngredientIndex(ingredients), choices })

function sizeOf({ meals, purchases, ownAmounts = [] }: Week, { recipes, index, choices }: Kitchen): WeekSize {
  const needs = withOwnAmounts(collectNeeds(meals, recipes, index), ownAmounts)
  const rules = readRules(choices, index)
  const isTicked = (purchase: Purchase) => {
    const need = needs.get(keyText(purchase.key))
    return need !== undefined && isEnough(purchase, need, rules)
  }
  return { meals: meals.length, ticked: purchases.filter(isTicked).length }
}

/** The same week with the own ids. Items that turn out to be one ingredient are joined. */
function translate(week: Week, own: OwnIds, { recipes, index }: Kitchen): Week {
  const meals = week.meals.map((meal): Meal => {
    if (meal.kind === 'text') return meal
    const { id, name } = own.recipe(meal.recipeId)
    return { ...meal, recipeId: id, name: name ?? meal.name }
  })
  const toOwn = (key: ItemKey): ItemKey =>
    key.kind === 'missing' ? { ...key, recipeId: own.recipe(key.recipeId).id } : key.kind === 'ingredient' ? { ...key, id: own.ingredient(key.id) } : key
  const bought = new Map(week.purchases.map((purchase) => [keyText(purchase.key), purchase]))
  const keys = new Map([...collectNeeds(week.meals, recipes, index).values(), ...week.purchases].map(({ key }) => [keyText(key), key]))
  const groups = new Map<string, { key: ItemKey; parts: (Purchase | undefined)[] }>()
  for (const [id, fileKey] of keys) {
    const key = toOwn(fileKey)
    const group = groups.get(keyText(key)) ?? { key, parts: [] }
    group.parts.push(bought.get(id))
    groups.set(keyText(key), group)
  }
  // An amount for one of two items that are one here says nothing about the whole.
  const ownAmounts = week.ownAmounts?.map((own) => ({ ...own, key: toOwn(own.key) })).filter(({ key }) => groups.get(keyText(key))?.parts.length === 1)
  return { ...week, meals, purchases: [...groups.values()].flatMap(({ key, parts }) => joinPurchases(parts, key) ?? []), ...(ownAmounts && { ownAmounts }) }
}

export interface WeekMatches {
  /** Weeks of the file that have nothing here, and those that are different here. */
  added: Week[]
  different: Week[]
  conflicts: WeekConflict[]
}

/** Compares the file's weeks with the own ones. */
export function matchWeeks(file: Library, stored: { weeks: Week[]; kitchen: Kitchen }, own: OwnIds): WeekMatches {
  const mine = new Map(stored.weeks.map((week) => [week.start, week]))
  const kitchen = toKitchen(file)
  const matches: WeekMatches = { added: [], different: [], conflicts: [] }
  for (const week of file.weeks ?? []) {
    if (isEmpty(week)) continue
    const other = mine.get(week.start)
    if (!other) matches.added.push(week)
    else if (choicesOf(other) !== choicesOf(translate(week, own, kitchen))) {
      matches.different.push(week)
      matches.conflicts.push({ start: week.start, own: sizeOf(other, stored.kitchen), file: sizeOf(week, kitchen) })
    }
  }
  return matches
}

/** Weeks of a file as they are stored here, in place of the own ones. `meals` are all that are here now. */
export function placeWeeks(weeks: Week[], file: Library, own: OwnIds, meals: Meal[], newId: () => string): Week[] {
  const kitchen = toKitchen(file)
  const starts = new Set(weeks.map(({ start }) => start))
  // A meal keeps its id when it moves, so here it may be in a week that stays.
  const taken = new Set(meals.filter(({ date }) => !starts.has(weekStart(date))).map(({ id }) => id))
  return weeks.map((week) => {
    const placed = translate(week, own, kitchen)
    return { ...placed, meals: placed.meals.map((meal) => (taken.has(meal.id) ? { ...meal, id: newId() } : meal)) }
  })
}

/** What makes two items the same, on devices that each gave them an id. */
const itemText = ({ text, amount }: TypedItem) => toText([nameKey(text), amount])

/** Items added by hand in a file that are not here yet. Each own item stands for one of the file, so that two of a kind stay two. */
export function findNewItems(items: TypedItem[], stored: TypedItem[], newId: () => string): TypedItem[] {
  const ids = new Set(stored.map(({ id }) => id))
  const free = new Map(stored.map((item) => [item.id, itemText(item)]))
  const rest = items.filter(({ id }) => !free.delete(id))
  const added = rest.filter((item) => {
    const same = [...free].find(([, key]) => key === itemText(item))
    return !same || !free.delete(same[0])
  })
  return added.map((item) => (ids.has(item.id) ? { ...item, id: newId() } : item))
}

/** Adds choices of a file to the own ones, which win. Returns those that change. */
export function addChoices(choices: ItemChoice[], stored: ItemChoice[]): ItemChoice[] {
  const own = new Map(stored.map((choice) => [choice.key, choice]))
  return choices.map((choice) => ({ ...choice, ...own.get(choice.key) })).filter((choice) => toText(choice) !== toText(own.get(choice.key)))
}
