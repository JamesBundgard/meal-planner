import { weekFrom } from '../domain/dates'
import { choiceKey, keyText, type ItemKey } from '../domain/itemKey'
import { byWeek } from '../domain/meal'
import type { Section } from '../domain/sections'
import { buildList, collectNeeds, detailsOf, isEnough, keyOfTyped, readRules, toBought, type ItemChoice, type ItemDetails, type ListItem, type TypedItem } from '../domain/shoppingList'
import { db } from './db'
import { readIndex } from './ingredients'
import { purchaseId, readNeedsOf, toStored } from './purchases'

export type ListedTyped = TypedItem & { key: ItemKey; section: Section }

const readChosenRules = async () => readRules(await db.choices.toArray(), await readIndex())

/** Items that people typed, oldest first. */
export async function listTyped(): Promise<ListedTyped[]> {
  const items = await db.typedItems.orderBy('createdAt').toArray()
  const index = await readIndex()
  const { sectionOf } = await readChosenRules()
  return items.map((item) => {
    const key = keyOfTyped(item, index)
    return { ...item, key, section: sectionOf(key) }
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
  const recipes = new Map((await db.recipes.toArray()).map((recipe) => [recipe.id, recipe]))
  const index = await readIndex()
  const rules = await readChosenRules()
  return [...byWeek(meals)]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([week, own]) => {
      const { items, removed } = buildList(collectNeeds(own, recipes, index), purchases.filter((purchase) => purchase.week === week), rules)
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

const forPurchases = [db.purchases, db.meals, db.recipes, db.ingredients]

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

export async function addTyped(input: string): Promise<void> {
  const text = input.trim()
  if (text) await db.typedItems.add({ id: crypto.randomUUID(), text, checked: false, createdAt: Date.now() })
}

/** Changes the text of a typed item. Empty text changes nothing. */
export async function renameTyped(id: string, input: string): Promise<void> {
  const text = input.trim()
  if (text) await db.typedItems.update(id, { text })
}

export async function checkTyped(id: string, checked: boolean): Promise<void> {
  await db.typedItems.update(id, { checked })
}

export async function removeTyped(id: string): Promise<void> {
  await db.typedItems.delete(id)
}
