import { SAVED, type Collection } from '../domain/collection'
import { byName, cleanName, nameKey } from '../domain/names'
import type { Plan } from '../domain/plan'
import type { Recipe } from '../domain/recipe'
import { UserError } from '../domain/userError'
import { db } from './db'

/** All collections by name, with "Saved" first. */
export const listCollections = async (): Promise<Collection[]> =>
  (await db.collections.toArray()).sort((a, b) => Number(b.id === SAVED.id) - Number(a.id === SAVED.id) || byName(a, b))

export interface CollectionContent {
  collection: Collection
  plans: Plan[]
  recipes: Recipe[]
}

/** All collections with what is in them, by name. */
export async function listContents(): Promise<CollectionContent[]> {
  const [plans, recipes] = [(await db.plans.toArray()).sort(byName), (await db.recipes.toArray()).sort(byName)]
  return (await listCollections()).map((collection) => {
    const isIn = ({ collectionId }: Plan | Recipe) => collectionId === collection.id
    return { collection, plans: plans.filter(isIn), recipes: recipes.filter(isIn) }
  })
}

/** Creates a collection, or renames the one with this id. */
export async function saveCollection(input: string, id: string = crypto.randomUUID()): Promise<void> {
  const name = cleanName(input)
  if (!name) throw new UserError('A collection needs a name.')
  if (id === SAVED.id) throw new UserError(`“${SAVED.name}” keeps its name.`)
  await db.transaction('rw', db.collections, async () => {
    const taken = await db.collections.filter((other) => other.id !== id && nameKey(other.name) === nameKey(name)).first()
    if (taken) throw new UserError(`You already have a collection called “${taken.name}”.`)
    await db.collections.put({ id, name })
  })
}

/** Deletes a collection that holds nothing. */
export async function deleteCollection(id: string): Promise<void> {
  if (id === SAVED.id) throw new UserError(`“${SAVED.name}” can’t be deleted.`)
  await db.transaction('rw', db.collections, db.plans, db.recipes, async () => {
    const isIn = ({ collectionId }: Plan | Recipe) => collectionId === id
    if ((await db.plans.filter(isIn).count()) + (await db.recipes.filter(isIn).count())) {
      throw new UserError('This collection still has plans or recipes, so it can’t be deleted. Move them to another one first.')
    }
    await db.collections.delete(id)
  })
}
