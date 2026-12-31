import type { Collection } from './collection'
import { matchHomeItems, type HomeConflict, type HomeDecision } from './homeImport'
import type { HomeItem } from './home'
import type { Ingredient } from './ingredient'
import type { Library, Week } from './libraryFile'
import type { Meal } from './meal'
import { nameKey } from './names'
import type { Plan } from './plan'
import { ingredientIds, type Recipe } from './recipe'
import { ImportDraft, matchCollections, matchIngredients, type Conflicts, type Decision, type LibraryResult } from './recipeImport'
import type { ItemChoice, TypedItem, WeekOwnAmount, WeekPurchase } from './shoppingList'
import { cleanTags, tagsIn } from './tags'
import { addChoices, findNewItems, matchWeeks, placeWeeks, toKitchen, toWeeks, type OwnIds, type WeekConflict, type WeekDecision } from './weekImport'

/** All that is here when a file is imported. */
export interface Stored {
  ingredients: Ingredient[]
  recipes: Recipe[]
  collections: Collection[]
  plans: Plan[]
  meals: Meal[]
  purchases: WeekPurchase[]
  ownAmounts: WeekOwnAmount[]
  typedItems: TypedItem[]
  choices: ItemChoice[]
  home: HomeItem[]
  /** By recipe id. Only those of picturesToCompare have to be there, because pictures are large. */
  images: ReadonlyMap<string, string>
}

/** What to write. Everything replaces what has its id, and each week replaces all that is in it. */
export interface Writes {
  ingredients: Ingredient[]
  recipes: Recipe[]
  collections: Collection[]
  plans: Plan[]
  images: ReadonlyMap<string, string>
  weeks: Week[]
  typedItems: TypedItem[]
  choices: ItemChoice[]
  home: HomeItem[]
}

export interface ImportResult extends LibraryResult {
  /** Mondays. */
  weeksAdded: string[]
  weeksReplaced: string[]
  weeksKept: string[]
  itemsAdded: number
  /** Food at home: how many, and the names of those that the file has too, but different. */
  homeAdded: number
  homeReplaced: string[]
  homeKept: string[]
}

export interface ImportOptions {
  decision?: Decision
  weekDecision?: WeekDecision
  homeDecision?: HomeDecision
  newId?: () => string
}

export type ImportPlan = { conflicts: Conflicts } | { weekConflicts: WeekConflict[] } | { homeConflicts: HomeConflict[] } | { result: ImportResult; writes: Writes }

/** The ids of stored recipes whose pictures an import may compare. */
export function picturesToCompare(file: Library, recipes: Recipe[]): string[] {
  const starts = file.recipes.map(({ name }) => nameKey(name))
  const ids = new Set(file.recipes.map(({ id }) => id))
  return recipes.filter(({ id, name }) => ids.has(id) || starts.some((start) => nameKey(name).startsWith(start))).map(({ id }) => id)
}

/** Leaves out the plans that would replace a stored one. */
function keepOwn(makeDraft: (keep: ReadonlySet<string>) => ImportDraft): ImportDraft {
  const kept: Conflicts['plans'] = []
  // Leaving one plan out can change what another one would do, so look again until none is replaced.
  for (;;) {
    const draft = makeDraft(new Set(kept.map(({ id }) => id)))
    if (!draft.conflicts.plans.length) {
      draft.result.kept.unshift(...kept.map(({ name }) => name))
      return draft
    }
    kept.push(...draft.conflicts.plans)
  }
}

/**
 * Works out what an import would do. When it would replace something that `decision` does not cover, the answer says
 * what. After that it does the same for weeks and
 * `weekDecision`, and then for the food at home and `homeDecision`.
 */
export function planImport(file: Library, stored: Stored, { decision, weekDecision, homeDecision, newId = () => crypto.randomUUID() }: ImportOptions = {}): ImportPlan {
  const { library, added, ids: ownIngredients } = matchIngredients(file, stored.ingredients)
  const known = tagsIn(stored.recipes)
  library.recipes = library.recipes.map((recipe) => ({ ...recipe, tags: cleanTags(recipe.tags, known) }))
  const collections = matchCollections(library, stored.collections)
  const makeDraft = (keep?: ReadonlySet<string>) => new ImportDraft(library, stored.recipes, stored.plans, stored.images, collections, newId, keep)

  const draft = decision === 'keep' ? keepOwn(makeDraft) : makeDraft()
  if (decision !== 'keep') {
    const { conflicts } = draft
    const seen =
      conflicts.plans.every(({ id }) => decision?.plans.some((plan) => plan.id === id)) &&
      conflicts.recipes.every(({ id }) => decision?.recipes.some((recipe) => recipe.id === id))
    // What a file has for weeks and lists is added, whatever people decide about recipes.
    const hasMore = [file.weeks, file.typedItems, file.choices, file.home].some((list) => list?.length)
    if (!seen) return { conflicts: { ...conflicts, canKeep: conflicts.canKeep || hasMore } }
  }

  const inFile = new Set(library.recipes.map(({ id }) => id))
  const own: OwnIds = {
    // A recipe that is in the file but not here can't be the same as any other.
    recipe: (id) => draft.findOwn(id) ?? { id: inFile.has(id) ? `new:${id}` : id },
    ingredient: (id) => ownIngredients.get(id) ?? id,
  }
  const matches = matchWeeks(file, { weeks: toWeeks(stored.meals, stored.purchases, stored.ownAmounts), kitchen: toKitchen(stored) }, own)
  if (weekDecision !== 'keep' && !matches.conflicts.every(({ start }) => weekDecision?.some((week) => week.start === start))) {
    return { weekConflicts: matches.conflicts }
  }
  const home = matchHomeItems(file.home ?? [], stored.home, own.ingredient, new Map([...file.ingredients, ...stored.ingredients].map(({ id, name }) => [id, name])))
  if (homeDecision !== 'keep' && !home.conflicts.every(({ id }) => homeDecision?.some((item) => item.id === id))) return { homeConflicts: home.conflicts }
  const homeTaken = [...home.added, ...(homeDecision === 'keep' ? [] : home.different)]
  const replaced = weekDecision === 'keep' ? [] : matches.different
  const taken = [...matches.added, ...replaced]
  draft.addMissing(taken.flatMap(({ meals }) => meals.flatMap((meal) => (meal.kind === 'recipe' ? meal.recipeId : []))))

  // Ingredients of recipes that were left out are not needed. Those that no recipe uses come with a full export.
  const idsIn = (recipes: Iterable<Recipe>) => new Set([...recipes].flatMap((recipe) => [...ingredientIds(recipe)]))
  const [offered, needed] = [idsIn(library.recipes), idsIn(draft.recipes.values())]
  // Collections that hold nothing also come with a full export.
  const filled = new Set([...library.plans, ...library.recipes].map(({ collectionId }) => collectionId))
  const used = new Set([...draft.plans, ...draft.recipes.values()].map(({ collectionId }) => collectionId))
  const existing = new Set(stored.collections.map(({ id }) => id))
  const created = [...collections].flatMap(([fileId, collection]) =>
    !existing.has(collection.id) && (used.has(collection.id) || !filled.has(fileId)) ? collection : [])
  const typedItems = findNewItems(file.typedItems ?? [], stored.typedItems, newId)
    .map((item) => (item.ingredientId ? { ...item, ingredientId: own.ingredient(item.ingredientId) } : item))
  for (const { ingredientId } of typedItems) if (ingredientId) needed.add(ingredientId)
  for (const { ingredientId } of homeTaken) needed.add(ingredientId)

  return {
    result: {
      ...draft.result,
      collectionsAdded: created.map(({ name }) => name),
      weeksAdded: matches.added.map(({ start }) => start),
      weeksReplaced: replaced.map(({ start }) => start),
      weeksKept: weekDecision === 'keep' ? matches.conflicts.map(({ start }) => start) : [],
      itemsAdded: typedItems.length,
      homeAdded: home.added.length,
      homeReplaced: homeDecision === 'keep' ? [] : home.conflicts.map(({ name }) => name),
      homeKept: homeDecision === 'keep' ? home.conflicts.map(({ name }) => name) : [],
    },
    writes: {
      ingredients: added.filter(({ id }) => needed.has(id) || !offered.has(id)),
      recipes: [...draft.recipes.values()],
      images: draft.images,
      plans: draft.plans,
      collections: created,
      weeks: placeWeeks(taken, file, own, stored.meals, newId),
      typedItems,
      choices: addChoices(file.choices ?? [], stored.choices),
      home: homeTaken,
    },
  }
}
