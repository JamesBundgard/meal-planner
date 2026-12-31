import type { Table } from 'dexie'
import { toChosen, toParts, usualUnit } from '../domain/chosenAmount'
import { weekFrom } from '../domain/dates'
import { makeIngredient, type Ingredient } from '../domain/ingredient'
import { nameIn, type IngredientIndex } from '../domain/ingredientIndex'
import { choiceKey, keyText, type ItemKey } from '../domain/itemKey'
import { byWeek } from '../domain/meal'
import type { Section } from '../domain/sections'
import { buildList, collectNeeds, detailsOf, isEnough, readRules, readTyped, toBought, withOwnAmounts, type ItemChoice, type ItemDetails, type ListItem, type TypedItem } from '../domain/shoppingList'
import { toText } from '../domain/toText'
import type { Total } from '../domain/totals'
import type { Amount } from '../domain/units'
import { UserError } from '../domain/userError'
import { db } from './db'
import { readIndex } from './ingredients'
import { purchaseId, toStored } from './purchases'
import { NEED_TABLES, readNeedsOf } from './weeks'

export type ListedTyped = TypedItem & { key: ItemKey; name: string; amounts: Total[]; section: Section; isStaple: boolean; isAtHome: boolean }

/** Whether something of an item is at home. */
async function readIsAtHome(index: IngredientIndex): Promise<(key: ItemKey) => boolean> {
  const ids = new Set(await db.home.toCollection().primaryKeys())
  return (key) => ids.size > 0 && key.kind !== 'missing' && ids.has((key.kind === 'ingredient' ? key.id : index.find(nameIn(key.text))?.id) ?? '')
}

const readChosenRules = async () => readRules(await db.choices.toArray(), await readIndex())

/** Items that people added by hand, oldest first. */
export async function listTyped(): Promise<ListedTyped[]> {
  const items = await db.typedItems.orderBy('createdAt').toArray()
  const index = await readIndex()
  const { sectionOf, isStaple } = await readChosenRules()
  const isAtHome = await readIsAtHome(index)
  return items.map((item) => {
    const { key, name, amount } = readTyped(item, index)
    return { ...item, key, name, amounts: amount ? [toChosen(amount)] : [], section: sectionOf(key), isStaple: isStaple(key), isAtHome: isAtHome(key) }
  })
}

/** An item with its week. */
export type ListedItem = ListItem & { week: string; isAtHome: boolean }

/** The amounts that the list shows. That of a planned staple only matters when someone chose it. */
export const listedAmounts = (item: ListedItem | ListedTyped): Total[] => ('week' in item && item.isStaple && !item.planned ? [] : item.amounts)

export interface ListWeek {
  week: string
  items: ListedItem[]
  /** Ticked items that were taken off the list. */
  removed: number
}

/** The lists of this week and later ones, made from their meals. */
export async function listWeeks(thisWeek = weekFrom(undefined)): Promise<ListWeek[]> {
  const meals = await db.meals.where('date').aboveOrEqual(thisWeek).toArray()
  const purchases = await db.purchases.where('week').aboveOrEqual(thisWeek).toArray()
  const chosen = await db.ownAmounts.where('week').aboveOrEqual(thisWeek).toArray()
  const recipes = new Map((await db.recipes.toArray()).map((recipe) => [recipe.id, recipe]))
  const index = await readIndex()
  const rules = await readChosenRules()
  const isAtHome = await readIsAtHome(index)
  return [...byWeek(meals)]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([week, own]) => {
      const isOfWeek = (decision: { week: string }) => decision.week === week
      const { items, removed } = buildList(withOwnAmounts(collectNeeds(own, recipes, index), chosen.filter(isOfWeek)), purchases.filter(isOfWeek), rules)
      return { week, items: items.map((item) => ({ ...item, week, isAtHome: isAtHome(item.key) })), removed }
    })
    .filter(({ items, removed }) => items.length + removed > 0)
}

/** What is behind an item. Null when no meal of the week needs it any more. */
export async function readDetails(week: string, key: ItemKey): Promise<ItemDetails | null> {
  const need = (await readNeedsOf(week)).get(keyText(key))
  if (!need) return null
  const recipes = (await db.recipes.bulkGet(need.uses.map(({ recipeId = '' }) => recipeId))).filter((recipe) => recipe !== undefined)
  return detailsOf(need, new Map(recipes.map((recipe) => [recipe.id, recipe])))
}

/** Remembers a choice for an item without an ingredient. */
async function choose(key: ItemKey, choice: Omit<ItemChoice, 'key'>): Promise<void> {
  await db.transaction('rw', db.choices, async () => {
    const id = choiceKey(key)
    await db.choices.put({ ...(await db.choices.get(id)), key: id, ...choice })
  })
}

/** Remembers whether an item is a staple, for this list and later ones. */
export async function setStaple(key: ItemKey, isStaple: boolean): Promise<void> {
  if (key.kind !== 'ingredient') await choose(key, { isStaple })
  else await db.ingredients.update(key.id, { isStaple })
}

/** Remembers where an item is in the store, for this list and later ones. */
export async function setSection(key: ItemKey, section: Section): Promise<void> {
  if (key.kind !== 'ingredient') await choose(key, { section })
  else await db.ingredients.update(key.id, { section })
}

const forPurchases: Table[] = [db.purchases, ...NEED_TABLES]

/** Ticks an item for what is needed of it now, or forgets that it was bought. */
export async function setBought(week: string, key: ItemKey, isBought: boolean): Promise<void> {
  await db.transaction('rw', forPurchases, async () => {
    const need = (await readNeedsOf(week)).get(keyText(key))
    if (!isBought) await db.purchases.delete(purchaseId(week, key))
    else if (need) await db.purchases.put(toStored(week, { key, bought: toBought(need.amounts) }))
  })
}

/** Takes an item off a week's list. It counts as bought, so it comes back only when more is needed. */
export async function takeOff(week: string, key: ItemKey): Promise<void> {
  await db.transaction('rw', [...forPurchases, db.choices], async () => {
    const need = (await readNeedsOf(week)).get(keyText(key))
    if (!need) return
    const purchase = await db.purchases.get(purchaseId(week, key))
    const bought = purchase && isEnough(purchase, need, await readChosenRules()) ? purchase.bought : toBought(need.amounts)
    await db.purchases.put(toStored(week, { key, bought, removed: true }))
  })
}

/** Puts a week's removed items back on the list, still ticked. */
export async function restoreRemoved(week: string): Promise<void> {
  await db.purchases.where('week').equals(week).modify((purchase) => {
    delete purchase.removed
  })
}

/** Chooses how much of an item a week needs, in place of what its meals need. No amounts, or the planned ones, end that. */
export async function setOwnAmounts(week: string, key: ItemKey, amounts: Amount[]): Promise<void> {
  await db.transaction('rw', NEED_TABLES, async () => {
    const need = (await readNeedsOf(week)).get(keyText(key))
    if (!need) return
    if (!amounts.length || toText(amounts) === toText(toParts(need.planned ?? need.amounts))) await db.ownAmounts.delete(purchaseId(week, key))
    else await db.ownAmounts.put(toStored(week, { key, amounts }))
  })
}

/** Something to add by hand: an ingredient, or the name and section of one that isn't there yet. */
export type NewItem = { ingredientId: string } | { name: string; section: Section }

/** The ingredient that people chose. A new one goes in the ingredient list, so it is found the next time. Call it in a transaction. */
export async function ensureIngredient(what: NewItem): Promise<{ ingredient: Ingredient; isNew: boolean }> {
  const index = await readIndex()
  const known = 'name' in what ? index.find(what.name) : index.byId.get(what.ingredientId)
  if (known) return { ingredient: known, isNew: false }
  if (!('name' in what) || !what.name.trim()) throw new UserError('This ingredient no longer exists.')
  const ingredient = { ...makeIngredient(what.name, index.byId), section: what.section }
  await db.ingredients.add(ingredient)
  return { ingredient, isNew: true }
}

/** Adds an item by hand and returns its name. */
export async function addItem(what: NewItem, amount?: Amount): Promise<string> {
  return db.transaction('rw', db.ingredients, db.typedItems, async () => {
    const { ingredient } = await ensureIngredient(what)
    await db.typedItems.add({ id: crypto.randomUUID(), text: ingredient.name, ingredientId: ingredient.id, ...(amount && { amount }), checked: false, createdAt: Date.now() })
    return ingredient.name
  })
}

/** The unit that recipes use most for an ingredient. Empty when they use none. */
export const readUsualUnit = async (ingredientId: string): Promise<string> => usualUnit(await db.recipes.toArray(), ingredientId)

/** Changes how much of an item that was added by hand is needed, or leaves that open. */
export async function setTypedAmount(id: string, amount: Amount | undefined): Promise<void> {
  await db.transaction('rw', db.typedItems, db.ingredients, async () => {
    const item = await db.typedItems.get(id)
    if (!item) return
    const { amount: _, ...rest } = item
    // An older item can have its amount in its text.
    await db.typedItems.put({ ...rest, text: readTyped(item, await readIndex()).name, ...(amount && { amount }) })
  })
}

export async function checkTyped(id: string, checked: boolean): Promise<void> {
  await db.typedItems.update(id, { checked })
}

export async function removeTyped(id: string): Promise<void> {
  await db.typedItems.delete(id)
}
