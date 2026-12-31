import * as v from 'valibot'
import { FilledText } from './names'
import { singular } from './plural'
import { isUsualStaple, SECTIONS, usualSection } from './sections'
import { AmountSchema } from './units'


/** Something to buy. Recipes refer to it by id, so its name can change. */
export const IngredientSchema = v.object({
  /** Such as "yellow-onion". */
  id: FilledText,
  name: FilledText,
  /** Other names that mean the same. */
  aliases: v.array(v.string()),
  section: v.picklist(SECTIONS.map(({ id }) => id)),
  isStaple: v.boolean(),
})
export type Ingredient = v.InferOutput<typeof IngredientSchema>

export const SubstitutionSchema = v.object({
  /** What to use, such as "3 shallots". */
  text: v.string(),
  ingredientId: v.optional(v.string()),
  /** Missing means the same amount. */
  amount: v.optional(AmountSchema),
  note: v.optional(v.string()),
})
export type Substitution = v.InferOutput<typeof SubstitutionSchema>

/** What the words of a line mean in the shop. */
export const ShopSchema = v.object({
  /** Worth knowing there, such as "small" or "6- to 8-ounce". */
  notes: v.optional(v.array(v.string())),
  /** What is used of a lemon, lime or orange. The whole fruit when missing. */
  part: v.optional(v.picklist(['juice', 'zest', 'wedges'])),
  /** The fruit for the juice also gives the wedges. */
  hasWedges: v.optional(v.boolean()),
  /** More than the stated amount, as in "plus extra for serving", or an amount that the line does not say. */
  isExtra: v.optional(v.boolean()),
  /** Comes with the ingredient itself, so it adds nothing to buy: the oil from a jar of tomatoes. */
  isIncluded: v.optional(v.boolean()),
})
export type Shop = v.InferOutput<typeof ShopSchema>

export const RecipeIngredientSchema = v.object({
  /** The line as shown. */
  text: v.string(),
  /** Missing until the line is matched to an ingredient. */
  ingredientId: v.optional(v.string()),
  /** Missing for "salt" and the like. */
  amount: v.optional(AmountSchema),
  /** The same amount in another way, such as 10 cups for 10 ounces. */
  equivalent: v.optional(AmountSchema),
  preparation: v.optional(v.string()),
  /** Read from the line by readShop. Missing when it says nothing. */
  shop: v.optional(ShopSchema),
  substitutions: v.array(SubstitutionSchema),
})
export type RecipeIngredient = v.InferOutput<typeof RecipeIngredientSchema>

/** The same for names that differ only in case, accents, spaces or plural. */
export const ingredientKey = (name: string): string =>
  singular(name.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim().replace(/\s+/g, ' '))

const slug = (name: string): string =>
  name.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
    .replace(/¼/g, '1-4').replace(/⅜/g, '3-8').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '')

export function makeIngredient(name: string, takenIds: { has(id: string): boolean }): Ingredient {
  const title = name.trim().replace(/\s+/g, ' ').replace(/^./u, (letter) => letter.toUpperCase())
  const base = slug(title) || 'ingredient'
  let id = base
  for (let count = 2; takenIds.has(id); count++) id = `${base}-${count}`
  const plain = title.toLowerCase()
  return { id, name: title, aliases: [], section: usualSection(plain), isStaple: isUsualStaple(plain) }
}
