import { expect, test } from 'vitest'
import { SAVED } from './collection'
import type { Library } from './libraryFile'
import { planImport, type Stored } from './planImport'
import type { Recipe } from './recipe'

const recipe = (id: string, notes = ''): Recipe => ({ id, collectionId: 'saved', name: id, servings: 2, ingredients: [], steps: [], link: '', notes, tags: [] })
const file = (more: Partial<Library>): Library => ({ format: 'meal-planner-library', version: 3, ingredients: [], recipes: [], images: {}, collections: [SAVED], plans: [], ...more })
const stored = (more: Partial<Stored> = {}): Stored =>
  ({ ingredients: [], recipes: [], collections: [SAVED], plans: [], meals: [], purchases: [], ownAmounts: [], typedItems: [], choices: [], home: [], images: new Map(), ...more })

test('works out what to write, without a database', () => {
  const plan = planImport(file({ recipes: [recipe('chili')] }), stored())
  expect(plan).toMatchObject({ result: { recipesAdded: 1 }, writes: { recipes: [{ id: 'chili' }], collections: [], weeks: [] } })
})

test('changes neither the file nor what is stored', () => {
  const [incoming, own] = [file({ recipes: [recipe('chili', 'new')] }), stored({ recipes: [recipe('chili', 'old')] })]
  const before = JSON.stringify([incoming, own])
  expect(planImport(incoming, own)).toEqual({ conflicts: { plans: [], recipes: [{ id: 'chili', name: 'chili' }], canKeep: true } })
  expect(planImport(incoming, own, { decision: { plans: [], recipes: [{ id: 'chili', name: 'chili' }] } })).toMatchObject({ writes: { recipes: [{ notes: 'new' }] } })
  expect(JSON.stringify([incoming, own])).toBe(before)
})

test('a meal whose id is taken in another week gets a new one', () => {
  const meal = (date: string) => ({ id: 'm', kind: 'text' as const, title: 'soup', date, slot: 'other' as const })
  const plan = planImport(file({ weeks: [{ start: '2026-12-28', meals: [meal('2026-12-28')], purchases: [] }] }), stored({ meals: [meal('2027-01-04')] }), { newId: () => 'new' })
  expect(plan).toMatchObject({ writes: { weeks: [{ meals: [{ id: 'new' }] }] } })
})
