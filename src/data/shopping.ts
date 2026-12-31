import type { Table } from 'dexie'
import { toChosen, toParts, usualUnit } from '../domain/chosenAmount'
import { weekFrom } from '../domain/dates'
import { makeIngredient } from '../domain/ingredient'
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

export type ListedTyped = TypedItem & { key: ItemKey; name: string; amounts: Total[]; section: Section; isStaple: boolean }

const readChosenRules = async () => readRules(await db.choices.toArray(), await readIndex())

/** Items that people added by hand, oldest first. */
export async function listTyped(): Promise<ListedTyped[]> {
  const items = await db.typedItems.orderBy('createdAt').toArray()
  const index = await readIndex()
  const { sectionOf, isStaple } = await readChosenRules()
  return items.map((item) => {
    const { key, name, amount } = readTyped(item, index)
    return { ...item, key, name, amounts: amount ? [toChosen(amount)] : [], section: sectionOf(key), isStaple: isStaple(key) }
  })
}

/** An item with its week. */
export type ListedItem = ListItem & { week: string }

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
  return [...byWeek(meals)]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([week, own]) => {
      const isOfWeek = (decision: { week: string }) => decision.week === week
      const { items, removed } = buildList(withOwnAmounts(collectNeeds(own, recipes, index), chosen.filter(isOfWeek)), purchases.filter(isOfWeek), rules)
      return { week, items: items.map((item) => ({ ...item, week })), removed }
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

/** Takes the ticked items of a week off its list. Typed ones, by their ids, go for good. */
export async function clearChecked({ week: wanted, typedIds = [] }: { week?: string; typedIds?: string[] }): Promise<void> {
  await db.transaction('rw', [...forPurchases, db.choices, db.typedItems], async () => {
    await db.typedItems.where('id').anyOf(typedIds).and(({ checked }) => checked).delete()
    for (const { week, items } of wanted ? await listWeeks(wanted) : []) {
      if (week !== wanted) continue
      const ids = items.filter(({ isChecked }) => isChecked).map(({ key }) => purchaseId(week, key))
      await db.purchases.where('id').anyOf(ids).modify({ removed: true })
    }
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

/** Adds an item by hand and returns its name. A new ingredient goes in the ingredient list, so it is found the next time. */
export async function addItem(what: NewItem, amount?: Amount): Promise<string> {
  return db.transaction('rw', db.ingredients, db.typedItems, async () => {
    const index = await readIndex()
    let ingredient = 'name' in what ? index.find(what.name) : index.byId.get(what.ingredientId)
    if (!ingredient && 'name' in what && what.name.trim()) {
      ingredient = { ...makeIngredient(what.name, index.byId), section: what.section }
      await db.ingredients.add(ingredient)
    }
    if (!ingredient) throw new UserError('This ingredient no longer exists.')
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
