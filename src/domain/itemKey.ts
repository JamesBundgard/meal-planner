import * as v from 'valibot'
import { ingredientKey } from './ingredient'
import { nameIn } from './ingredientIndex'

const Text = v.pipe(v.string(), v.minLength(1))

/** What an item on the shopping list is. */
export const ItemKeySchema = v.variant('kind', [
  v.object({ kind: v.literal('ingredient'), id: Text }),
  /** A line without an ingredient, in lower case. */
  v.object({ kind: v.literal('typed'), text: Text }),
  /** The ingredients of a recipe that was deleted. */
  v.object({ kind: v.literal('missing'), recipeId: Text }),
])
export type ItemKey = v.InferOutput<typeof ItemKeySchema>

export const typedKey = (text: string): ItemKey => ({ kind: 'typed', text: text.trim().toLowerCase() })

/** The key as text, for the database and for maps. Different keys always give different text. */
export const keyText = (key: ItemKey): string => `${key.kind}:${key.kind === 'ingredient' ? key.id : key.kind === 'typed' ? key.text : key.recipeId}`

/** Lines without an ingredient share a choice when they only differ in their amount. */
export const choiceKey = (key: ItemKey): string =>
  keyText(key.kind === 'typed' ? { kind: 'typed', text: ingredientKey(nameIn(key.text) || key.text) } : key)
