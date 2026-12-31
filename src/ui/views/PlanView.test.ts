// @vitest-environment happy-dom
import 'fake-indexeddb/auto'
import { mount, type VueWrapper } from '@vue/test-utils'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { createMemoryHistory } from 'vue-router'
import { db } from '../../data/db'
import { reset } from '../../data/testing'
import App from '../App.vue'
import { createAppRouter } from '../router'

const plan = (id: string, name: string) => ({ id, collectionId: 'saved', name, overview: '', meals: [] })
let page: VueWrapper

async function openPlan() {
  const router = createAppRouter(createMemoryHistory())
  await router.push('/plans/a?week=2026-12-28')
  page = mount(App, { global: { plugins: [router] }, attachTo: document.body })
  await vi.waitFor(() => expect(page.get('h1').text()).toBe('Week 1'))
  return router
}
const button = (text: string) => page.findAll('button').find((found) => (found.attributes('aria-label') ?? found.text()) === text)!

beforeEach(async () => {
  await reset()
  await db.plans.bulkPut([plan('a', 'Week 1'), plan('b', 'Week 2')])
})
afterEach(() => {
  page.unmount()
  vi.unstubAllGlobals()
})

test('renames a plan, and says so when the name is taken', async () => {
  await openPlan()
  await button('Edit Week 1').trigger('click')
  await page.get('dialog input').setValue('week 2')
  await page.get('dialog form').trigger('submit')
  await vi.waitFor(() => expect(page.get('dialog [role=alert]').text()).toContain('already has a plan called “Week 2”'))
  await page.get('dialog input').setValue('Easy week')
  await page.get('dialog form').trigger('submit')
  await vi.waitFor(() => expect(page.get('h1').text()).toBe('Easy week'))
  expect(page.find('dialog').exists()).toBe(false)
})

test('deletes a plan after a yes, and goes back to the list of plans', async () => {
  const confirm = vi.fn().mockReturnValueOnce(false).mockReturnValue(true)
  vi.stubGlobal('confirm', confirm)
  const router = await openPlan()
  const remove = async () => {
    await button('More for Week 1').trigger('click')
    await button('Delete').trigger('click')
  }
  await remove()
  await vi.waitFor(() => expect(confirm).toHaveBeenCalledWith(expect.stringMatching(/“Week 1”.*recipes stay/)))
  expect(await db.plans.count()).toBe(2)
  await remove()
  await vi.waitFor(() => expect(router.currentRoute.value.fullPath).toBe('/plans?week=2026-12-28'))
  expect((await db.plans.toArray()).map(({ id }) => id)).toEqual(['b'])
})

test('moves a plan to another collection from its edit sheet', async () => {
  await db.collections.put({ id: 'book', name: 'My Book' })
  await openPlan()
  await button('Edit Week 1').trigger('click')
  await vi.waitFor(() => page.get('dialog select option[value=book]'))
  await page.get('dialog select').setValue('book')
  await page.get('dialog form').trigger('submit')
  await vi.waitFor(async () => expect((await db.plans.get('a'))!.collectionId).toBe('book'))
})
