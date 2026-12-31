import { expect, test } from 'vitest'
import { fromName, toName } from './history'

test.each([
  ['/plan', 'plan'],
  ['/plan?week=2026-12-28', 'plan--q-week-2026-12-28'],
  ['/plans/meal-plan-01?week=2026-12-28', 'plans--meal-plan-01--q-week-2026-12-28'],
  ['/recipes/bean-chili?servings=4', 'recipes--bean-chili--q-servings-4'],
  ['/recipes/bean-chili/edit', 'recipes--bean-chili--edit'],
  ['/recipes/a--b', 'recipes--x-612d2d62'],
  ['/recipes/q-1-2', 'recipes--x-712d312d32'],
  ['/recipes/caf%C3%A9%2F1', 'recipes--x-636166c3a92f31'],
  ['/', ''],
])('%s is #%s and back', (route, name) => {
  expect(toName(route)).toBe(name)
  expect(name).toMatch(/^[A-Za-z0-9-]*$/)
  expect(fromName(name)).toBe(route)
})
