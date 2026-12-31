import { addDays } from '../domain/dates'
import type { HomeConflict } from '../domain/homeImport'
import type { Library } from '../domain/libraryFile'
import { picturesToCompare, planImport, type ImportOptions, type ImportResult, type Stored } from '../domain/planImport'
import type { Conflicts } from '../domain/recipeImport'
import type { WeekConflict } from '../domain/weekImport'
import { db } from './db'
import { toStored } from './purchases'
import { changePlanned } from './weeks'

async function readStored(file: Library): Promise<Stored> {
  const recipes = await db.recipes.toArray()
  const pictures = (await db.recipeImages.bulkGet(picturesToCompare(file, recipes))).filter((picture) => picture !== undefined)
  return {
    recipes,
    images: new Map(pictures.map(({ recipeId, src }) => [recipeId, src])),
    ingredients: await db.ingredients.toArray(),
    collections: await db.collections.toArray(),
    plans: await db.plans.toArray(),
    meals: await db.meals.toArray(),
    purchases: await db.purchases.toArray(),
    ownAmounts: await db.ownAmounts.toArray(),
    typedItems: await db.typedItems.toArray(),
    choices: await db.choices.toArray(),
    home: await db.home.toArray(),
  }
}

/** Imports a library, all or nothing. When planImport finds something that nobody decided about, nothing is written. */
export async function importLibrary(
  file: Library,
  options: ImportOptions = {},
): Promise<ImportResult | { conflicts: Conflicts } | { weekConflicts: WeekConflict[] } | { homeConflicts: HomeConflict[] }> {
  return db.transaction('rw', db.tables, async () => {
    const plan = planImport(file, await readStored(file), options)
    if (!('writes' in plan)) return plan
    const { writes, result } = plan
    await changePlanned(async () => {
      await db.ingredients.bulkPut(writes.ingredients)
      await db.recipes.bulkPut(writes.recipes)
      await db.recipeImages.bulkPut([...writes.images].map(([recipeId, src]) => ({ recipeId, src })))
      await db.plans.bulkPut(writes.plans)
      await db.collections.bulkPut(writes.collections)
      for (const { start } of writes.weeks) {
        await db.meals.where('date').between(start, addDays(start, 6), true, true).delete()
        await db.purchases.where('week').equals(start).delete()
      }
      for (const { start, meals, purchases } of writes.weeks) {
        await db.meals.bulkPut(meals)
        await db.purchases.bulkPut(purchases.map((purchase) => toStored(start, purchase)))
      }
    }, db.tables)
    for (const { start, ownAmounts = [] } of writes.weeks) {
      await db.ownAmounts.where('week').equals(start).delete()
      await db.ownAmounts.bulkPut(ownAmounts.map((own) => toStored(start, own)))
    }
    await db.typedItems.bulkPut(writes.typedItems)
    await db.choices.bulkPut(writes.choices)
    await db.home.bulkPut(writes.home)
    return result
  })
}
