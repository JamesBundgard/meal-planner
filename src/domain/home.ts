import * as v from 'valibot'
import { toChosen, toParts } from './chosenAmount'
import { addDays, DaySchema, daysBetween } from './dates'
import { ingredientKey } from './ingredient'
import { nameIn, type IngredientIndex } from './ingredientIndex'
import { byName } from './names'
import { isWater } from './parseLine'
import type { Recipe } from './recipe'
import { isUsualStaple, type Section } from './sections'
import { addAmounts, type Total } from './totals'
import { AmountSchema } from './units'

/** Food that someone has at home. There is one for each ingredient. Nothing is ever taken from it without people doing so. */
export const HomeItemSchema = v.object({
  ingredientId: v.pipe(v.string(), v.minLength(1)),
  /** Empty when nobody said how much. Amounts that don't add up, such as a pound and two cans, are apart. */
  amounts: v.array(AmountSchema),
  added: DaySchema,
  /** Only when someone set it. */
  expires: v.optional(DaySchema),
})
export type HomeItem = v.InferOutput<typeof HomeItemSchema>

/** Joins what is at home of two ingredients that turned out to be the same, with the dates of the one to use first. */
export function joinHome(a: HomeItem, b: HomeItem, ingredientId: string): HomeItem {
  const amounts: Total[] = []
  for (const { amounts: own } of [a, b]) addAmounts(amounts, own.map(toChosen), 1)
  const expires = [a.expires, b.expires].filter((day) => day !== undefined).sort()[0]
  return { ingredientId, amounts: toParts(amounts), added: a.added < b.added ? a.added : b.added, ...(expires && { expires }) }
}

export type Freshness = 'expired' | 'soon' | 'fine'
/** How many days before its expiration date an item asks for attention. */
const SOON = 3

/** What an expiration date means today. The day itself is still in time. */
export function freshnessOf({ expires }: Pick<HomeItem, 'expires'>, today: string): Freshness {
  if (!expires) return 'fine'
  const left = daysBetween(today, expires)
  return left < 0 ? 'expired' : left <= SOON ? 'soon' : 'fine'
}

/** How many days food usually keeps. It only helps to order food and recipes, and never shows as an expiration date. */
const SHELF_LIFE: Record<Section, number> = {
  prepared: 4, produce: 7, seafood: 2, deli: 14, bread: 5, meat: 3, dry: 365, dairy: 14, frozen: 90, other: 30,
}

/** The day to use an item by: its expiration date, or else a guess from its store section. */
export const useByDay = ({ added, expires }: Pick<HomeItem, 'added' | 'expires'>, section: Section): string => expires ?? addDays(added, SHELF_LIFE[section])

/** Beyond this many days, more time makes no difference. */
const SPAN = 30
const share = (days: number) => Math.min(Math.max(days, 0), SPAN) / SPAN

/** How much an item wants to be used, from 0 to 1. Time since it was bought counts a little more than time until it expires. */
export function urgencyOf(item: HomeItem, section: Section, today: string): number {
  const left = daysBetween(today, useByDay(item, section))
  return 0.6 * share(daysBetween(item.added, today)) + 0.4 * (1 - share(left))
}

/** What is at home, by the ingredient's id, with the list of ingredients. */
export interface AtHome {
  items: ReadonlyMap<string, HomeItem>
  index: IngredientIndex
}

export interface HomeMatch {
  /** What the recipe can use, the most urgent first. */
  used: { id: string; name: string; insteadOf?: string; isExpired: boolean }[]
  /** How many ingredients the recipe has, without staples and water. */
  total: number
  /** The average urgency of what it can use. */
  score: number
}

/** What a recipe can use of the food at home. Undefined when that is nothing. Staples count for nothing: almost every recipe has them. */
export function matchHome({ ingredients }: Pick<Recipe, 'ingredients'>, { items, index }: AtHome, today: string): HomeMatch | undefined {
  const needed = new Map<string, { name: string; swaps: string[] }>()
  for (const { text, ingredientId = '', shop, substitutions } of ingredients) {
    const typed = index.byId.has(ingredientId) ? '' : nameIn(text) || text
    const ingredient = index.byId.get(ingredientId) ?? index.find(typed)
    if (shop?.isIncluded || (ingredient ? ingredient.isStaple : isWater(typed) || isUsualStaple(typed))) continue
    const id = ingredient?.id ?? `typed:${ingredientKey(typed)}`
    const need = needed.get(id) ?? { name: ingredient?.name ?? typed, swaps: [] }
    needed.set(id, need)
    need.swaps.push(...substitutions.flatMap((swap) => swap.ingredientId ?? []))
  }

  const isFree = (id: string) => items.has(id) && !used.has(id) && index.byId.get(id)?.isStaple === false
  /** What it replaces, by the id of what is at home. */
  const used = new Map<string, string | undefined>()
  for (const id of needed.keys()) if (isFree(id)) used.set(id, undefined)
  // One thing at home can only stand in once, and not where the recipe needs it itself.
  for (const [id, { name, swaps }] of needed) {
    const swap = used.has(id) ? undefined : swaps.find(isFree)
    if (swap) used.set(swap, name)
  }
  if (!used.size) return undefined

  const found = [...used].map(([id, insteadOf]) => {
    const { name, section } = index.byId.get(id)!
    const item = items.get(id)!
    return { id, name, ...(insteadOf && { insteadOf }), isExpired: freshnessOf(item, today) === 'expired', urgency: urgencyOf(item, section, today) }
  }).sort((a, b) => b.urgency - a.urgency || byName(a, b))
  const score = found.reduce((sum, { urgency }) => sum + urgency, 0) / found.length
  return { used: found.map(({ urgency: _, ...use }) => use), total: needed.size, score }
}

/** The recipes that can use something at home: first those that use the most, then what wants to be used soonest, then by name. */
export function rankByHome<T extends Pick<Recipe, 'name' | 'ingredients'>>(recipes: T[], atHome: AtHome, today: string): { recipe: T; match: HomeMatch }[] {
  return recipes
    .flatMap((recipe) => {
      const match = matchHome(recipe, atHome, today)
      return match ? { recipe, match } : []
    })
    .sort((a, b) => {
      const byScore = b.match.score - a.match.score
      // Adding up in another order can leave a tiny difference.
      return b.match.used.length - a.match.used.length || (Math.abs(byScore) > 1e-9 ? byScore : byName(a.recipe, b.recipe))
    })
}
