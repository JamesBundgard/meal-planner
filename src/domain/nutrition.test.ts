import { expect, test } from 'vitest'
import { totalCalories } from './nutrition'

test('calories of a meal are those of all its servings', () => {
  expect(totalCalories({ nutrition: { calories: 750 } }, 4)).toBe(3000)
  expect(totalCalories({ nutrition: { calories: 333 } }, 1.5)).toBe(500)
  expect(totalCalories({ nutrition: { calories: 0 } }, 4)).toBe(0)
})

test('calories stay unknown without a value, and when servings count batches', () => {
  expect(totalCalories({}, 4)).toBeUndefined()
  expect(totalCalories({ nutrition: { protein: 20 } }, 4)).toBeUndefined()
  expect(totalCalories({ nutrition: { calories: 90 }, makes: 'Makes 1 jar' }, 2)).toBeUndefined()
})
