import { expect, test } from 'vitest'
import { pickRandom } from './random'

test('every item of a list has the same chance', () => {
  const list = ['a', 'b', 'c', 'd']
  expect([0, 0.24, 0.25, 0.5, 0.74, 0.75, 0.999].map((value) => pickRandom(list, () => value))).toEqual(['a', 'a', 'b', 'c', 'c', 'd', 'd'])
  expect(pickRandom([], () => 0)).toBeUndefined()
})
