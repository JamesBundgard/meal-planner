import { placeKey, SAVED, type Collection } from '../domain/collection'
import { withNames, type Meal } from '../domain/meal'
import { cleanName } from '../domain/names'
import { replacedBy, toPlanMeals, usePlan, type Plan } from '../domain/plan'
import { UserError } from '../domain/userError'
import { db } from './db'
import { readWeek, withPresentNames, writeMeals } from './meals'

export async function getPlan(id: string): Promise<Plan | null> {
  return (await db.plans.get(id)) ?? null
}

/** The meals of a week that a plan would replace. */
export const mealsReplacedBy = async (plan: Plan, start: string): Promise<Meal[]> => withPresentNames(replacedBy(plan, await readWeek(start), start))

/** Fills a week from a plan. */
export async function applyPlan(plan: Plan, start: string): Promise<void> {
  await db.transaction('rw', db.meals, db.recipes, async () => {
    const recipes = new Map((await db.recipes.toArray()).map((recipe) => [recipe.id, recipe]))
    await writeMeals(usePlan(plan, await readWeek(start), start, recipes))
  })
}

/**
 * Saves a week's meals as a plan in "Saved". When the name is taken there, it saves nothing and returns false, unless
 * `overwrite` is set. Overwriting keeps the plan's id.
 */
export async function saveWeekAsPlan(
  start: string,
  { name, overview, overwrite = false }: { name: string; overview: string; overwrite?: boolean },
): Promise<boolean> {
  return db.transaction('rw', db.meals, db.recipes, db.plans, async () => {
    const place = placeKey({ collectionId: SAVED.id, name })
    const taken = await db.plans.filter((plan) => placeKey(plan) === place).first()
    if (taken && !overwrite) return false
    const names = new Map((await db.recipes.toArray()).map(({ id, name }) => [id, name]))
    await db.plans.put({
      id: taken?.id ?? crypto.randomUUID(),
      collectionId: SAVED.id,
      name: cleanName(name),
      overview: overview.trim(),
      meals: toPlanMeals(withNames(await readWeek(start), names), names),
    })
    return true
  })
}

/** Throws when another plan in the collection has the name. */
async function checkName(id: string, name: string, collection: Collection | undefined): Promise<void> {
  if (!collection) return
  const place = placeKey({ collectionId: collection.id, name })
  const taken = await db.plans.filter((other) => other.id !== id && placeKey(other) === place).first()
  if (taken) throw new UserError(`“${collection.name}” already has a plan called “${taken.name}”.`)
}

export async function renamePlan(id: string, input: string): Promise<void> {
  const name = cleanName(input)
  if (!name) throw new UserError('A plan needs a name.')
  await db.transaction('rw', db.collections, db.plans, async () => {
    const plan = await db.plans.get(id)
    if (!plan) throw new UserError('This plan no longer exists.')
    await checkName(id, name, await db.collections.get(plan.collectionId))
    await db.plans.update(id, { name })
  })
}

/** Deletes a plan. Its recipes stay, and so do the weeks that were filled from it: those have meals of their own. */
export async function deletePlan(id: string): Promise<void> {
  await db.plans.delete(id)
}

export async function movePlan(id: string, collectionId: string): Promise<void> {
  await db.transaction('rw', db.collections, db.plans, async () => {
    const [plan, target] = [await db.plans.get(id), await db.collections.get(collectionId)]
    if (!plan || !target) throw new UserError('The plan or the collection no longer exists.')
    await checkName(id, plan.name, target)
    await db.plans.update(id, { collectionId })
  })
}
