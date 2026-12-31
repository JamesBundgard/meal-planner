import type { Table } from 'dexie'
import { toChosen, toParts } from '../domain/chosenAmount'
import { toDay } from '../domain/dates'
import type { AtHome, HomeItem } from '../domain/home'
import { makeIngredient, type Ingredient } from '../domain/ingredient'
import { nameIn } from '../domain/ingredientIndex'
import { byName } from '../domain/names'
import { readLine } from '../domain/parseLine'
import { ingredientIds } from '../domain/recipe'
import type { Section } from '../domain/sections'
import { addAmounts, TIMES, type Total } from '../domain/totals'
import type { Amount } from '../domain/units'
import { db } from './db'
import { readIndex } from './ingredients'
import { purchaseId } from './purchases'
import { ensureIngredient, listedAmounts, listTyped, listWeeks, type ListedItem, type ListedTyped, type NewItem } from './shopping'
import { NEED_TABLES } from './weeks'

export type ListedHome = HomeItem & { name: string; section: Section }

/** The food at home, by name. */
export async function listHome(): Promise<ListedHome[]> {
  const { byId } = await readIndex()
  return (await db.home.toArray())
    .flatMap((item) => {
      const ingredient = byId.get(item.ingredientId)
      return ingredient ? { ...item, name: ingredient.name, section: ingredient.section } : []
    })
    .sort(byName)
}

/** The same for finding recipes that use it. */
export const readAtHome = async (): Promise<AtHome> =>
  ({ items: new Map((await db.home.toArray()).map((item) => [item.ingredientId, item])), index: await readIndex() })

export const getHome = async (ingredientId: string): Promise<HomeItem | null> => (await db.home.get(ingredientId)) ?? null

/** Takes a change back. */
export type Undo = () => Promise<void>

/** Puts items back as they were before a change. Those that were not there go. */
async function putBack(ids: string[], before: (HomeItem | undefined)[]): Promise<void> {
  await db.home.bulkDelete(ids)
  await db.home.bulkPut(before.filter((item) => item !== undefined))
}

/** Deletes ingredients that were only made for a change that people took back. */
async function dropCreated(created: Ingredient[]): Promise<void> {
  if (!created.length) return
  const used = new Set((await db.recipes.toArray()).flatMap((recipe) => [...ingredientIds(recipe)]))
  await db.ingredients.bulkDelete(created.map(({ id }) => id).filter((id) => !used.has(id)))
}

/** Adds food. What was there of the same ingredient is replaced, because nobody says when that is used up. */
export async function addHome(what: NewItem, { amount, expires }: { amount?: Amount; expires?: string } = {}, today = toDay(new Date())): Promise<{ name: string; isReplaced: boolean; undo: Undo }> {
  return db.transaction('rw', db.home, db.ingredients, async () => {
    const { ingredient, isNew } = await ensureIngredient(what)
    const { id, name } = ingredient
    const before = await db.home.get(id)
    await db.home.put({ ingredientId: id, amounts: amount ? [amount] : [], added: today, ...(expires && { expires }) })
    const undo = () => db.transaction('rw', db.home, db.ingredients, db.recipes, async () => {
      await putBack([id], [before])
      await dropCreated(isNew ? [ingredient] : [])
    })
    return { name, isReplaced: before !== undefined, undo }
  })
}

/** Changes what is known about an item. An expiration date of undefined takes it away. */
export async function changeHome(ingredientId: string, changes: Partial<Omit<HomeItem, 'ingredientId'>>): Promise<void> {
  await db.transaction('rw', db.home, async () => {
    const item = await db.home.get(ingredientId)
    if (!item) return
    const { expires, ...changed } = { ...item, ...changes }
    await db.home.put({ ...changed, ...(expires && { expires }) })
  })
}

export async function removeHome(ingredientId: string): Promise<Undo> {
  const before = await getHome(ingredientId)
  await db.home.delete(ingredientId)
  return async () => {
    if (before) await db.home.put(before)
  }
}

/** The name and the amounts of an item on the list that has no ingredient. Its text can have the amount in it. */
function readPlain({ key, name, amounts }: ListedItem | ListedTyped): { name: string; amounts: Total[] } {
  if (key.kind !== 'typed') return { name, amounts }
  const [read] = readLine(key.text)
  const times = amounts.find(({ unit }) => unit === TIMES)?.amount ?? 1
  const own = amounts.filter(({ unit }) => unit !== TIMES)
  return { name: read?.name || nameIn(name) || name, amounts: own.length || !read?.amount ? own : [toChosen({ ...read.amount, quantity: read.amount.quantity * times })] }
}

/**
 * Moves the ticked items of a week's list to the food at home, with the amounts that the list shows. Typed ones come by
 * their ids. They leave the list as something that was bought. An item without an ingredient gets one, like those that
 * people add by hand. The ingredients of a deleted recipe are not known, so they only leave the list.
 */
export async function moveToHome({ week, typedIds = [] }: { week?: string; typedIds?: string[] }, today = toDay(new Date())): Promise<{ count: number; undo: Undo }> {
  const tables: Table[] = [...NEED_TABLES, db.purchases, db.choices, db.typedItems, db.home]
  return db.transaction('rw', tables, async () => {
    const typed = (await listTyped()).filter(({ id, checked }) => checked && typedIds.includes(id))
    const list = week ? (await listWeeks(week)).find((other) => other.week === week) : undefined
    const planned = (list?.items ?? []).filter(({ isChecked }) => isChecked)
    const index = await readIndex()
    const byId = new Map(index.byId)
    const created: Ingredient[] = []
    const bought = new Map<string, Total[]>()
    const known = [...typed, ...planned].filter(({ key }) => key.kind !== 'missing')
    for (const item of known) {
      const { name, amounts } = readPlain({ ...item, amounts: listedAmounts(item) })
      let ingredient = item.key.kind === 'ingredient' ? byId.get(item.key.id) : (index.find(name) ?? created.find((other) => other.name.toLowerCase() === name.toLowerCase()))
      if (!ingredient) {
        ingredient = { ...makeIngredient(name, byId), section: item.section, isStaple: item.isStaple }
        created.push(ingredient)
        byId.set(ingredient.id, ingredient)
      }
      const total = bought.get(ingredient.id) ?? []
      addAmounts(total, amounts, 1)
      bought.set(ingredient.id, total)
    }

    const ids = [...bought.keys()]
    const purchaseIds = planned.map(({ key }) => purchaseId(week!, key))
    const before = {
      home: await db.home.bulkGet(ids),
      typed: (await db.typedItems.bulkGet(typed.map(({ id }) => id))).filter((item) => item !== undefined),
      purchases: (await db.purchases.bulkGet(purchaseIds)).filter((purchase) => purchase !== undefined),
    }
    await db.ingredients.bulkAdd(created)
    await db.home.bulkPut([...bought].map(([ingredientId, amounts]) => ({ ingredientId, amounts: toParts(amounts), added: today })))
    await db.typedItems.bulkDelete(before.typed.map(({ id }) => id))
    await db.purchases.where('id').anyOf(purchaseIds).modify({ removed: true })

    const undo = () => db.transaction('rw', tables, async () => {
      await putBack(ids, before.home)
      await db.typedItems.bulkPut(before.typed)
      await db.purchases.bulkPut(before.purchases)
      await dropCreated(created)
    })
    return { count: known.length, undo }
  })
}
