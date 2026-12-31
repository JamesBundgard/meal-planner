import { ingredientKey, type Ingredient } from '../domain/ingredient'
import { IngredientIndex, isUnmatched } from '../domain/ingredientIndex'
import { joinHome } from '../domain/home'
import { keyText, type ItemKey } from '../domain/itemKey'
import { byName, cleanName } from '../domain/names'
import { ingredientIds, withIngredientIds, type Recipe } from '../domain/recipe'
import { joinPurchases } from '../domain/shoppingList'
import { UserError } from '../domain/userError'
import { db } from './db'
import { toStored } from './purchases'
import { readNeedsOf } from './weeks'

export const readIndex = async (): Promise<IngredientIndex> => new IngredientIndex(await db.ingredients.toArray())

const uses = (recipe: Recipe, id: string) => ingredientIds(recipe).has(id)

export interface ListedIngredient extends Ingredient {
  /** The number of recipes that use it, also as a substitution. */
  recipes: number
}

export async function listIngredients(): Promise<ListedIngredient[]> {
  const counts = new Map<string, number>()
  for (const recipe of await db.recipes.toArray()) for (const id of ingredientIds(recipe)) counts.set(id, (counts.get(id) ?? 0) + 1)
  return (await db.ingredients.toArray())
    .map((ingredient) => ({ ...ingredient, recipes: counts.get(ingredient.id) ?? 0 }))
    .sort(byName)
}

export interface UnmatchedLine {
  text: string
  recipe: string
  recipeId: string
}

/** Lines that no ingredient is known for. They are on the shopping list as typed. */
export async function listUnmatched(): Promise<UnmatchedLine[]> {
  return (await db.recipes.toArray()).flatMap(({ id, name, ingredients }) =>
    ingredients.filter(isUnmatched).map(({ text }) => ({ text, recipe: name, recipeId: id })))
}

/** An ingredient with the recipes that use it. Null when it does not exist. */
export async function getIngredient(id: string): Promise<{ ingredient: Ingredient; recipes: { id: string; name: string }[]; isAtHome: boolean } | null> {
  const ingredient = await db.ingredients.get(id)
  if (!ingredient) return null
  const recipes = (await db.recipes.toArray()).filter((recipe) => uses(recipe, id)).map(({ id, name }) => ({ id, name }))
  return { ingredient, recipes: recipes.sort(byName), isAtHome: (await db.home.where('ingredientId').equals(id).count()) > 0 }
}

/** Saves a changed ingredient. Two ingredients can't share a name, because a typed line has to mean one of them. */
export async function saveIngredient(changed: Ingredient): Promise<void> {
  const name = cleanName(changed.name)
  if (!name) throw new UserError('An ingredient needs a name.')
  const seen = new Set([ingredientKey(name)])
  const aliases = changed.aliases.map(cleanName).filter((alias) => {
    const key = ingredientKey(alias)
    return key && !seen.has(key) && seen.add(key)
  })
  await db.transaction('rw', db.ingredients, async () => {
    const others = new IngredientIndex((await db.ingredients.toArray()).filter(({ id }) => id !== changed.id))
    for (const text of [name, ...aliases]) {
      const taken = others.find(text)
      if (taken) throw new UserError(`“${text}” already belongs to ${taken.name}. Choose another name, or merge the two.`)
    }
    await db.ingredients.put({ ...changed, name, aliases })
  })
}

/** Makes one ingredient a part of another, which keeps its name, section and staple choice. */
export async function mergeIngredient(fromId: string, intoId: string): Promise<void> {
  if (fromId === intoId) return
  await db.transaction('rw', [db.ingredients, db.recipes, db.meals, db.purchases, db.ownAmounts, db.typedItems, db.home], async () => {
    const [from, into] = await db.ingredients.bulkGet([fromId, intoId])
    if (!from || !into) throw new UserError('One of the two no longer exists.')
    await joinBought(fromId, intoId)
    // Someone chose these for one of the two, and now they are one.
    await db.ownAmounts.filter(({ key }) => key.kind === 'ingredient' && [fromId, intoId].includes(key.id)).delete()
    await db.typedItems.filter(({ ingredientId }) => ingredientId === fromId).modify({ ingredientId: intoId })
    const [moving, there] = await db.home.bulkGet([fromId, intoId])
    if (moving) await db.home.put(there ? joinHome(moving, there, intoId) : { ...moving, ingredientId: intoId })
    await db.home.delete(fromId)
    await db.ingredients.delete(fromId)
    const names = new Map([...into.aliases, from.name, ...from.aliases].map((alias) => [ingredientKey(alias), alias]))
    names.delete(ingredientKey(into.name))
    await db.ingredients.put({ ...into, aliases: [...names.values()] })

    const moved = (await db.recipes.toArray()).filter((recipe) => uses(recipe, fromId))
    await db.recipes.bulkPut(moved.map((recipe) => withIngredientIds(recipe, (id) => (id === fromId ? intoId : id))))
  })
}

/** Joins what was bought of two ingredients, in every week. It has to know what each of them was needed for, so it comes first. */
async function joinBought(fromId: string, intoId: string): Promise<void> {
  const keys = [fromId, intoId].map((id): ItemKey => ({ kind: 'ingredient', id }))
  const ids = keys.map(keyText)
  const purchases = await db.purchases.filter(({ key }) => ids.includes(keyText(key))).toArray()
  for (const week of new Set(purchases.map((purchase) => purchase.week))) {
    const own = purchases.filter((purchase) => purchase.week === week)
    const needs = await readNeedsOf(week)
    const parts = ids.flatMap((id) => {
      const bought = own.find(({ key }) => keyText(key) === id)
      return bought || needs.has(id) ? [bought] : []
    })
    const joined = joinPurchases(parts, keys[1]!)
    await db.purchases.bulkDelete(own.map(({ id }) => id))
    if (joined) await db.purchases.put(toStored(week, joined))
  }
}

/** Deletes an ingredient that no recipe uses, also from the food at home. */
export async function deleteIngredient(id: string): Promise<void> {
  await db.transaction('rw', db.ingredients, db.recipes, db.home, async () => {
    const count = await db.recipes.filter((recipe) => uses(recipe, id)).count()
    if (count) throw new UserError(`${count} ${count === 1 ? 'recipe uses' : 'recipes use'} this ingredient, so it can’t be deleted. Merge it into another one instead.`)
    await db.ingredients.delete(id)
    await db.home.delete(id)
  })
}

/** What a recipe's lines need in the ingredient list: new ingredients, and new names for those that are there. */
export interface ListChanges {
  created: Ingredient[]
  /** Names that lines use for an ingredient, by its id. */
  aliases: { id: string; alias: string }[]
}

/** Saves what the lines of a recipe still use. Names that already mean something stay as they are. */
export async function applyChanges({ created, aliases }: ListChanges, recipe: Pick<Recipe, 'ingredients'>): Promise<void> {
  const used = ingredientIds(recipe)
  await db.ingredients.bulkPut(created.filter(({ id }) => used.has(id)))
  for (const { id, alias } of aliases) {
    if (!used.has(id) || (await readIndex()).find(alias)) continue
    await db.ingredients.where('id').equals(id).modify((ingredient) => {
      ingredient.aliases.push(alias.toLowerCase())
    })
  }
}
