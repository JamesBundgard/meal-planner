import Dexie, { type EntityTable } from 'dexie'
import { SAVED, type Collection } from '../domain/collection'
import type { HomeItem } from '../domain/home'
import type { Ingredient } from '../domain/ingredient'
import type { Meal } from '../domain/meal'
import type { Plan } from '../domain/plan'
import type { Recipe } from '../domain/recipe'
import type { ItemChoice, TypedItem, WeekOwnAmount, WeekPurchase } from '../domain/shoppingList'

/** Kept apart from recipes so that listing recipes does not load every picture. */
export interface RecipeImage {
  recipeId: string
  /** A data:image/ URL. */
  src: string
}

/** See purchaseId. */
export type StoredPurchase = WeekPurchase & { id: string }
export type StoredOwnAmount = WeekOwnAmount & { id: string }

/**
 * Data already on people's devices: add a new version() for any schema change, never edit an old one.
 * The databases "meal-planner" and "meal-planner-2" hold older layouts. The app no longer reads them, and leaves them alone.
 */
export class PlannerDb extends Dexie {
  recipes!: EntityTable<Recipe, 'id'>
  recipeImages!: EntityTable<RecipeImage, 'recipeId'>
  ingredients!: EntityTable<Ingredient, 'id'>
  collections!: EntityTable<Collection, 'id'>
  plans!: EntityTable<Plan, 'id'>
  meals!: EntityTable<Meal, 'id'>
  purchases!: EntityTable<StoredPurchase, 'id'>
  typedItems!: EntityTable<TypedItem, 'id'>
  choices!: EntityTable<ItemChoice, 'key'>
  ownAmounts!: EntityTable<StoredOwnAmount, 'id'>
  home!: EntityTable<HomeItem, 'ingredientId'>

  constructor(name = 'meal-planner-3') {
    super(name)
    this.version(1).stores({
      recipes: 'id', recipeImages: 'recipeId', ingredients: 'id', collections: 'id', plans: 'id',
      meals: 'id, date', purchases: 'id, week', typedItems: 'id, createdAt', choices: 'key',
    })
    this.version(2).stores({ ownAmounts: 'id, week' })
    this.version(3).stores({ home: 'ingredientId' })
    this.on('populate', (change) => change.table('collections').add(SAVED))
  }
}

export const db = new PlannerDb()
