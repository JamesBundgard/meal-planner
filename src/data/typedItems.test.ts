import 'fake-indexeddb/auto'
import { beforeEach, expect, test } from 'vitest'
import { PlannerDb } from './db'
import { addTyped, checkTyped, clearChecked, listTyped, removeTyped, renameTyped } from './shopping'
import { reset } from './testing'

beforeEach(reset)

const texts = async () => (await listTyped()).map(({ text }) => text)

test('trims text and ignores blank input', async () => {
  await addTyped('  Milk ')
  await addTyped('   ')
  expect(await texts()).toEqual(['Milk'])
})

test('clears only checked items', async () => {
  await addTyped('Milk')
  await addTyped('Eggs')
  const ids = (await listTyped()).map(({ id }) => id)
  const milk = (await listTyped()).find(({ text }) => text === 'Milk')!
  await checkTyped(milk.id, true)
  await clearChecked({ typedIds: ids })
  expect(await texts()).toEqual(['Eggs'])
})

test('can be edited and removed', async () => {
  await addTyped('Mlk')
  const { id } = (await listTyped())[0]!
  await renameTyped(id, ' Milk ')
  await renameTyped(id, ' ')
  expect(await texts()).toEqual(['Milk'])
  await removeTyped(id)
  expect(await texts()).toEqual([])
})

test('items survive reopening the database', async () => {
  await addTyped('Bread')
  const reopened = new PlannerDb()
  expect(await reopened.typedItems.count()).toBe(1)
  reopened.close()
})
