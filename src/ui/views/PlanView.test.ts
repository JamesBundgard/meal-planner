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

async function openSheet() {
  const router = createAppRouter(createMemoryHistory())
  await router.push('/plans/a?week=2026-12-28')
  page = mount(App, { global: { plugins: [router] }, attachTo: document.body })
  await vi.waitFor(() => button('Edit').trigger('click'))
  await vi.waitFor(() => expect(page.find('dialog').exists()).toBe(true))
  return router
}
const button = (text: string) => page.findAll('button').find((found) => found.text() === text)!

beforeEach(async () => {
  await reset()
  await db.plans.bulkPut([plan('a', 'Week 1'), plan('b', 'Week 2')])
})
afterEach(() => {
  page.unmount()
  vi.unstubAllGlobals()
})

test('renames a plan, and says so when the name is taken', async () => {
  await openSheet()
  await page.get('dialog input').setValue('week 2')
  await page.get('dialog form').trigger('submit')
  await vi.waitFor(() => expect(page.get('dialog [role=alert]').text()).toContain('already has a plan called “Week 2”'))
  await page.get('dialog input').setValue('Easy week')
  await page.get('dialog form').trigger('submit')
  await vi.waitFor(() => expect(page.get('h1').text()).toBe('Easy week'))
  expect(page.find('dialog').exists()).toBe(false)
})

test('deletes a plan after a yes, and goes to its collection', async () => {
  const confirm = vi.fn().mockReturnValueOnce(false).mockReturnValue(true)
  vi.stubGlobal('confirm', confirm)
  const router = await openSheet()
  await button('Delete').trigger('click')
  await vi.waitFor(() => expect(confirm).toHaveBeenCalledWith(expect.stringMatching(/“Week 1”.*recipes stay/)))
  expect(await db.plans.count()).toBe(2)
  await button('Delete').trigger('click')
  await vi.waitFor(() => expect(router.currentRoute.value.fullPath).toBe('/collections/saved?week=2026-12-28'))
  expect((await db.plans.toArray()).map(({ id }) => id)).toEqual(['b'])
})
