import { placeKey, type Collection } from './collection'
import type { Ingredient } from './ingredient'
import { IngredientIndex } from './ingredientIndex'
import type { Library } from './libraryFile'
import { cleanName, nameKey } from './names'
import { liveMeals, mealsKey, recipesOf, type Plan } from './plan'
import { withIngredientIds, type Recipe } from './recipe'
import { toText } from './toText'
import { UserError } from './userError'

export interface LibraryResult {
  /** Names of new plans. */
  added: string[]
  /** Names of replaced plans. */
  overwritten: string[]
  /** Names of new collections. */
  collectionsAdded: string[]
  recipesAdded: number
  recipesUpdated: number
  /** Names of plans and recipes that differ in the file and were left as they are. */
  kept: string[]
  /** New names of recipes whose own name was taken by a different recipe. */
  renamed: string[]
  /** Plans and separate recipes that were already here. */
  unchanged: number
}

/** What a file would replace. */
export interface Conflicts {
  /** `newName` and `newCollection` are set when an overwrite would change the name or move the plan. */
  plans: { id: string; name: string; newName?: string; newCollection?: string }[]
  /** Recipes that no plan in the file uses. `newName` is set when an overwrite would change the name. */
  recipes: { id: string; name: string; newName?: string; newCollection?: string }[]
  /** Whether keeping one's own versions is any different from not importing the file. */
  canKeep: boolean
}

/** Overwrite these, which someone has seen, or keep everything that is here and add only what is new. */
export type Decision = Pick<Conflicts, 'plans' | 'recipes'> | 'keep'

/** A recipe's content as text, without its id, name and collection. */
const contentOf = (recipe: Recipe): string => toText({ ...recipe, id: undefined, name: undefined, collectionId: undefined, tags: [...recipe.tags].sort() })

const linesOf = ({ ingredients }: Recipe) => ingredients.map(({ text }) => text)

const isSameText = (a: string[], b: string[]) => a.length > 0 && a.join('\n') === b.join('\n')

/** Pictures that are stored as files can't be compared with one in a library file, so they count as the same. */
const isSameImage = (a: string, b: string | undefined) =>
  a === b || (b !== undefined && !(a.startsWith('data:') && b.startsWith('data:')))

/**
 * Finds the file's ingredients in the own list, by id, name or alias. Those keep their own name and choices, and the
 * recipes refer to them. Returns the ingredients that are new, and the own id for each id in the file.
 */
export function matchIngredients(library: Library, own: Ingredient[]): { library: Library; added: Ingredient[]; ids: Map<string, string> } {
  const all = [...own]
  let index = new IngredientIndex(all)
  const added: Ingredient[] = []
  const ids = new Map<string, string>()
  for (const ingredient of library.ingredients) {
    const names = [ingredient.name, ...ingredient.aliases]
    const found = index.byId.get(ingredient.id) ?? names.map((name) => index.find(name)).find((other) => other)
    if (found) {
      ids.set(ingredient.id, found.id)
      continue
    }
    ids.set(ingredient.id, ingredient.id)
    added.push(ingredient)
    all.push(ingredient)
    index = new IngredientIndex(all)
  }
  return { library: { ...library, recipes: library.recipes.map((recipe) => withIngredientIds(recipe, (id) => ids.get(id)!)) }, added, ids }
}

/**
 * Finds the file's collections in the own list, by id and then by name. Those keep their own name. Returns the own or new
 * one for each id in the file.
 */
export function matchCollections(library: Library, own: Collection[]): Map<string, Collection> {
  const matches = new Map<string, Collection>()
  for (const { id, name } of library.collections) {
    matches.set(id, own.find((other) => other.id === id) ?? own.find((other) => nameKey(other.name) === nameKey(name)) ?? { id, name: cleanName(name) })
  }
  return matches
}

/** Works out what an import would write, without writing it. */
export class ImportDraft {
  readonly recipes = new Map<string, Recipe>()
  readonly images = new Map<string, string>()
  readonly plans: Plan[] = []
  readonly result: LibraryResult = { added: [], overwritten: [], collectionsAdded: [], recipesAdded: 0, recipesUpdated: 0, kept: [], renamed: [], unchanged: 0 }
  readonly conflicts: Conflicts

  /** Stored recipes, with the changes so far. */
  private readonly current: Map<string, Recipe>
  private readonly updated = new Set<string>()
  /** The own recipe for each recipe id in the file. */
  private readonly places = new Map<string, string>()
  /** Ids of recipes that a plan in the file uses. */
  private readonly claimed = new Set<string>()
  /** The stored plan that each plan in the file would replace. */
  private readonly replaces: Map<Plan, Plan>
  private readonly storedNeeds: Map<Plan, Set<string>>
  private readonly fileNeeds: Map<Plan, Set<Recipe>>

  /** With `keep`, stored recipes stay as they are, and so do the stored plans whose ids are in it. */
  constructor(
    private readonly library: Library,
    private readonly stored: Recipe[],
    private readonly storedPlans: Plan[],
    private readonly storedImages: ReadonlyMap<string, string>,
    /** By their id in the file. */
    private readonly collections: Map<string, Collection>,
    private readonly newId: () => string,
    private readonly keep?: ReadonlySet<string>,
  ) {
    this.current = new Map(stored.map((recipe) => [recipe.id, recipe]))
    this.storedNeeds = new Map(
      storedPlans.map((plan) => [plan, new Set([...recipesOf(plan, stored)].map(({ id }) => id))]),
    )
    this.fileNeeds = new Map(library.plans.map((plan) => [plan, recipesOf(plan, library.recipes)]))
    const matches = this.matchPlans()
    this.replaces = new Map([...matches].filter(([, { id }]) => !keep?.has(id)))
    const plans = library.plans.filter((plan) => !matches.has(plan) || this.replaces.has(plan))

    const planIds = new Set(storedPlans.map(({ id }) => id))
    const storedIds = new Set(this.current.keys())
    const placed = plans.map((plan) => {
      const old = this.replaces.get(plan)
      const id = old?.id ?? (planIds.has(plan.id) ? this.newId() : plan.id)
      planIds.add(id)
      const name = old && nameKey(old.name) === nameKey(plan.name) ? old.name : cleanName(plan.name)
      const collectionId = this.collectionFor(plan).id
      return { ...plan, id, collectionId, name, ...this.placeRecipes(plan, old, name) }
    })
    const overwrites: Conflicts['plans'] = []
    for (const [index, { recipeIds, ...plan }] of placed.entries()) {
      const old = this.replaces.get(plans[index]!)
      const same =
        old && old.name === plan.name && old.collectionId === plan.collectionId &&
        old.overview === plan.overview && mealsKey(liveMeals(old, storedIds)) === mealsKey(plan.meals) &&
        !recipeIds.some((id) => this.updated.has(id))
      if (same) {
        this.result.unchanged++
        continue
      }
      this.plans.push(plan)
      this.result[old ? 'overwritten' : 'added'].push(plan.name)
      if (!old) continue
      overwrites.push({
        id: old.id, name: old.name,
        ...(old.name !== plan.name && { newName: plan.name }),
        ...(old.collectionId !== plan.collectionId && { newCollection: this.collectionFor(plans[index]!).name }),
      })
    }
    const newOnes = this.result.added.length
    const conflicts = this.addSeparateRecipes()
    this.result.recipesUpdated = this.updated.size
    this.result.recipesAdded = this.recipes.size - this.updated.size
    this.conflicts = { plans: overwrites, recipes: conflicts.recipes, canKeep: conflicts.recipes.length + conflicts.added + newOnes > 0 }
  }

  /** Where a recipe or plan of the file goes. */
  private collectionFor = ({ collectionId }: { collectionId: string }): Collection => this.collections.get(collectionId)!

  /**
   * Finds the stored version of each plan in the file: the one with its name in its collection, or else the one with
   * its id. Files from different books can use the same ids, so that one must also have half of its recipes.
   */
  private matchPlans(): Map<Plan, Plan> {
    const free = new Set(this.storedPlans)
    const matches = new Map<Plan, Plan>()
    const isSamePlace = (plan: Plan, old: Plan) => placeKey({ collectionId: this.collectionFor(plan).id, name: plan.name }) === placeKey(old)
    for (const isMatch of [
      (plan: Plan, old: Plan) => plan.id === old.id && isSamePlace(plan, old),
      isSamePlace,
      (plan: Plan, old: Plan) => plan.id === old.id && this.isAlike(plan, old),
    ]) {
      for (const plan of this.library.plans) {
        if (matches.has(plan)) continue
        const found = [...free].find((old) => isMatch(plan, old))
        if (!found) continue
        matches.set(plan, found)
        free.delete(found)
      }
    }
    return matches
  }

  /** Whether at least half of a plan's recipes are in the stored one, by name. Without recipes, its meals have to be the same. */
  private isAlike(plan: Plan, old: Plan): boolean {
    const needs = [...this.fileNeeds.get(plan)!].map(({ name }) => nameKey(name))
    if (!needs.length) return mealsKey(plan.meals) === mealsKey(old.meals)
    const own = [...this.storedNeeds.get(old)!].map((id) => nameKey(this.current.get(id)!.name))
    // An import may have added a plan's name to the recipe's.
    return needs.filter((name) => own.some((other) => other === name || other.startsWith(`${name} (`))).length * 2 >= needs.length
  }

  /** Whether the file puts a stored recipe in another collection. */
  private isMoved = (recipe: Recipe, stored: Recipe) => this.collectionFor(recipe).id !== stored.collectionId

  /** Finds or makes a place for each recipe of a plan. Returns its meals with the ids that the recipes got. */
  private placeRecipes(plan: Plan, old: Plan | undefined, planName: string): { meals: Plan['meals']; recipeIds: string[] } {
    const needed = [...this.fileNeeds.get(plan)!]
    const places = new Map<Recipe, Recipe>()
    const place = (recipe: Recipe): Recipe => {
      const known = places.get(recipe)
      if (known) return known
      const result = this.placeRecipe(recipe, planName, old)
      places.set(recipe, result)
      // Two plans can get different versions of a recipe. Weeks take the one that kept its id.
      if (!this.places.has(recipe.id) || result.id === recipe.id) this.places.set(recipe.id, result.id)
      this.claimed.add(result.id)
      return result
    }

    const byId = new Map(needed.map((recipe) => [recipe.id, place(recipe).id]))
    const meals = plan.meals.map((meal) => {
      if (meal.kind === 'text') return meal
      const recipeId = byId.get(meal.recipeId) ?? (this.current.has(meal.recipeId) ? meal.recipeId : undefined)
      if (!recipeId) throw new UserError(`The plan “${plan.name}” uses the recipe “${meal.recipeId}”, which is not in the file.`)
      return { ...meal, recipeId, name: this.current.get(recipeId)!.name }
    })
    return { meals, recipeIds: [...byId.values()] }
  }

  private placeRecipe(recipe: Recipe, planName: string, old: Plan | undefined): Recipe {
    const image = this.library.images[recipe.id]
    const content = contentOf(recipe)
    const names = (index: number) =>
      index === 0 ? recipe.name : `${recipe.name} (${planName}${index === 1 ? '' : ` ${index}`})`

    const mine = old && this.findReplaceable(recipe, old, [names(1), names(0)])
    if (mine) {
      const stored = this.imageOf(mine.id)
      const named = [names(0), names(1)].some((name) => nameKey(name) === nameKey(mine.name))
      if (named && contentOf(mine) === content && (!image || isSameImage(image, stored))) {
        return this.isMoved(recipe, mine) ? this.update({ ...mine, collectionId: this.collectionFor(recipe).id }) : mine
      }
    }

    let index = 0
    for (; ; index++) {
      const key = nameKey(names(index))
      const others = [...this.current.values()].filter((other) => other !== mine && nameKey(other.name) === key)
      const same = others.find((other) => {
        const stored = this.imageOf(other.id)
        return contentOf(other) === content && (!image || !stored || isSameImage(image, stored))
      })
      if (same) return same
      if (!others.length || (mine && nameKey(mine.name) === key)) break
    }

    const id = mine?.id ?? (this.current.has(recipe.id) ? this.newId() : recipe.id)
    const placed = { ...recipe, id, collectionId: this.collectionFor(recipe).id, name: names(index) }
    this.write(placed, image)
    if (mine) this.updated.add(id)
    else if (index > 0) this.result.renamed.push(placed.name)
    return placed
  }

  /**
   * The stored version of a plan's recipe, if no plan outside this import needs it as it is. With the same id it
   * is that recipe itself, so it changes for every plan that uses it.
   */
  private findReplaceable(recipe: Recipe, old: Plan, names: string[]): Recipe | undefined {
    const own = [...(this.storedNeeds.get(old) ?? [])].flatMap((id) => this.current.get(id) ?? [])
    const found =
      names.map((name) => own.find((other) => nameKey(other.name) === nameKey(name))).find((other) => other) ??
      // Renamed in the app or in the file, but otherwise much the same.
      own.find((other) => other.id === recipe.id && (isSameText(linesOf(other), linesOf(recipe)) || isSameText(other.steps, recipe.steps)))
    if (!found) return undefined
    if (found.id === recipe.id) return found
    const incoming = new Map([...this.replaces].map(([plan, stored]) => [stored, plan]))
    const free = [...this.storedNeeds].every(([plan, needs]) => {
      if (!needs.has(found.id)) return true
      const next = incoming.get(plan)
      return next !== undefined && this.fileNeeds.get(next)!.has(recipe)
    })
    return free ? found : undefined
  }

  /**
   * Places the recipes that no plan in the file uses. One with the id or else the name of a stored recipe is a new
   * version of it. Returns the stored recipes that this changes, and how many recipes are new.
   */
  private addSeparateRecipes(): { recipes: Conflicts['recipes']; added: number } {
    const used = new Set([...this.fileNeeds.values()].flatMap((needs) => [...needs]))
    const separate = this.library.recipes.filter((recipe) => !used.has(recipe))
    const ids = new Set(separate.map(({ id }) => id))
    const free = new Map(this.stored.filter(({ id }) => !this.claimed.has(id)).map((recipe) => [recipe.id, recipe]))
    const matches = new Map<Recipe, Recipe>()
    for (const recipe of separate) {
      const named = [...free.values()].filter(({ id, name }) => !ids.has(id) && nameKey(name) === nameKey(recipe.name))
      const match = free.get(recipe.id) ?? named.find((other) => contentOf(other) === contentOf(recipe)) ?? named[0]
      if (!match) continue
      matches.set(recipe, match)
      free.delete(match.id)
    }

    const recipes: Conflicts['recipes'] = []
    let added = 0
    for (const recipe of separate) {
      const image = this.library.images[recipe.id]
      const match = matches.get(recipe)
      if (!match) {
        const id = this.current.has(recipe.id) ? this.newId() : recipe.id
        this.write({ ...recipe, id, collectionId: this.collectionFor(recipe).id }, image)
        this.places.set(recipe.id, id)
        added++
        continue
      }
      this.places.set(recipe.id, match.id)
      const sameName = nameKey(match.name) === nameKey(recipe.name)
      const isMoved = this.isMoved(recipe, match)
      if (sameName && !isMoved && contentOf(match) === contentOf(recipe) && (!image || isSameImage(image, this.imageOf(match.id)))) this.result.unchanged++
      else if (this.keep) this.result.kept.push(match.name)
      else {
        const target = this.collectionFor(recipe)
        this.write({ ...recipe, id: match.id, collectionId: target.id }, image)
        this.updated.add(match.id)
        recipes.push({ id: match.id, name: match.name, ...(sameName ? {} : { newName: recipe.name }), ...(isMoved && { newCollection: target.name }) })
      }
    }
    return { recipes, added }
  }

  /** The own recipe for one in the file. Recipes of plans that were left out are looked up among those that are here. */
  findOwn(id: string): Recipe | undefined {
    const recipe = this.library.recipes.find((other) => other.id === id)
    const placed = this.current.get(this.places.get(id) ?? (recipe ? '' : id))
    if (placed || !recipe) return placed
    const isNamed = ({ name }: Recipe) => nameKey(name) === nameKey(recipe.name)
    // An import may have added a plan's name.
    const isAlike = (other: Recipe) => isNamed(other) || nameKey(other.name).startsWith(`${nameKey(recipe.name)} (`)
    const alike = [...this.current.values()].filter(isAlike)
    return alike.find((other) => contentOf(other) === contentOf(recipe)) ?? alike.find((other) => other.id === id) ?? alike.find(isNamed)
  }

  /** Adds the recipes that weeks of the file need and that are not here, because their plan was left out. */
  addMissing(ids: Iterable<string>): void {
    for (const id of ids) {
      const recipe = this.library.recipes.find((other) => other.id === id)
      if (!recipe || this.findOwn(id)) continue
      const own = this.current.has(id) ? this.newId() : id
      this.write({ ...recipe, id: own, collectionId: this.collectionFor(recipe).id }, this.library.images[id])
      this.places.set(id, own)
      this.result.recipesAdded++
    }
  }

  private imageOf(id: string): string | undefined {
    return this.images.get(id) ?? this.storedImages.get(id)
  }

  private update(recipe: Recipe): Recipe {
    this.write(recipe, undefined)
    this.updated.add(recipe.id)
    return recipe
  }

  private write(recipe: Recipe, image: string | undefined): void {
    this.current.set(recipe.id, recipe)
    this.recipes.set(recipe.id, recipe)
    if (image) this.images.set(recipe.id, image)
  }
}
