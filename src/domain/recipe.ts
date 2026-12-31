import * as v from 'valibot'
import { RecipeIngredientSchema } from './ingredient'
import { FilledText } from './names'
import { findNutritionProblem, NutritionSchema } from './nutrition'

/** `findProblem` has the rules for the values, with messages for people. */
export const RecipeSchema = v.object({
  id: v.pipe(v.string(), v.minLength(1)),
  /** The one collection that it is in. */
  collectionId: v.string(),
  name: FilledText,
  servings: v.number(),
  ingredients: v.array(RecipeIngredientSchema),
  /** One step per entry. */
  steps: v.array(v.string()),
  link: v.string(),
  notes: v.string(),
  /** Free text, such as "Main" or "Chicken". No two differ only in case. */
  tags: v.optional(v.array(v.string()), []),
  /** Upper end when a recipe serves a range, such as 4 to 6. */
  servingsMax: v.optional(v.number()),
  /** Yield of a recipe that is not counted in servings, such as "Makes about 1 cup". Servings then count batches. */
  makes: v.optional(v.string()),
  activeMinutes: v.optional(v.number()),
  /** Out of 10. */
  rating: v.optional(v.number()),
  ratingNote: v.optional(v.string()),
  description: v.optional(v.string()),
  nutrition: v.optional(NutritionSchema),
})
export type Recipe = v.InferOutput<typeof RecipeSchema>

/** Every id that a recipe refers to, each once. */
export const ingredientIds = ({ ingredients }: Pick<Recipe, 'ingredients'>): Set<string> =>
  new Set(ingredients.flatMap(({ ingredientId, substitutions }) => [ingredientId, ...substitutions.map((swap) => swap.ingredientId)].filter((id) => id !== undefined)))

/** Changes the ids that a recipe refers to. */
export function withIngredientIds(recipe: Recipe, idFor: (id: string) => string): Recipe {
  const change = <T extends { ingredientId?: string }>(part: T): T => (part.ingredientId ? { ...part, ingredientId: idFor(part.ingredientId) } : part)
  return { ...recipe, ingredients: recipe.ingredients.map((entry) => ({ ...change(entry), substitutions: entry.substitutions.map(change) })) }
}

const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)

/** Adds https:// where it is missing. Returns null for anything that is not a web address. */
export function normalizeLink(input: string): string | null {
  const text = input.trim()
  if (!text) return ''
  try {
    const url = new URL(/^[a-z][a-z\d+.-]*:/i.test(text) ? text : `https://${text}`)
    return ['http:', 'https:'].includes(url.protocol) && url.hostname.includes('.') ? url.href : null
  } catch {
    return null
  }
}

/** What is wrong with a recipe's name, numbers or link, for people. Undefined when nothing is. */
export function findProblem(recipe: { [Field in keyof Recipe]?: unknown }): string | undefined {
  const { name, servings, servingsMax, activeMinutes, rating, ratingNote, makes, description, link, nutrition } = recipe
  if (typeof name !== 'string' || !name.trim()) return 'A recipe needs a name.'
  if (!isNumber(servings) || servings <= 0) return `“${name}” needs servings above 0.`
  if (servingsMax !== undefined && !(isNumber(servingsMax) && servingsMax >= servings)) return `The highest number of servings of “${name}” must be at least ${servings}.`
  if (activeMinutes !== undefined && !(isNumber(activeMinutes) && activeMinutes > 0)) return `The active minutes of “${name}” must be a number above 0.`
  if (rating !== undefined && !(isNumber(rating) && rating >= 0 && rating <= 10)) return `The rating of “${name}” must be a number from 0 to 10.`
  const texts = { 'rating note': ratingNote, yield: makes, description }
  const wrong = Object.entries(texts).find(([, text]) => text !== undefined && typeof text !== 'string')
  if (wrong) return `The ${wrong[0]} of “${name}” must be text.`
  if (typeof link !== 'string' || normalizeLink(link) === null) return `The link of “${name}” is not a web address.`
  return findNutritionProblem(nutrition, name)
}

/** Typed instructions as steps, one per line. Numbering such as "1." goes, because steps are numbered when shown. */
export const toSteps = (text: string): string[] =>
  text.split('\n').map((line) => line.trim().replace(/^\d+[.)]\s+/, '')).filter(Boolean)
