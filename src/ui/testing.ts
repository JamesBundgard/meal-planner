import { mount, type VueWrapper } from '@vue/test-utils'
import { expect, vi } from 'vitest'
import { createMemoryHistory } from 'vue-router'
import App from './App.vue'
import { createAppRouter } from './router'

/** For tests: the whole app, used as people do. The functions wait for what they look for. */
export interface Screen {
  page: VueWrapper
  /** Presses the last button or link with this in its text or label. An open sheet covers the page. */
  press: (text: string) => Promise<void>
  /** Waits until the shopping list has exactly these amounts, over all its weeks. A tick is written as "✓". */
  expectList: (rows: string[]) => Promise<void>
  /** Waits until a day of the week on screen, from Monday, has exactly these meals. */
  expectDay: (day: number, meals: string[]) => Promise<void>
}

export async function openApp(path: string): Promise<Screen> {
  const router = createAppRouter(createMemoryHistory())
  await router.push(path)
  const page = mount(App, { props: { status: () => null }, global: { plugins: [router] }, attachTo: document.body })
  return {
    page,
    press: (text) =>
      vi.waitFor(async () => {
        const top = page.find('dialog').exists() ? page.get('dialog') : page
        const found = top.findAll('button, a').filter((element) => (element.attributes('aria-label') ?? element.text()).includes(text)).at(-1)
        if (!found) throw new Error(`There is no “${text}”`)
        await found.trigger('click')
      }),
    expectList: (rows) =>
      vi.waitFor(() => {
        expect(page.get('h1').text()).toBe('Shopping list')
        const shown = page.findAll('main .item').map((row) =>
          row.get('.name').text() + (row.find('.amount').exists() ? ` ${row.get('.amount').text()}` : '') + (row.get<HTMLInputElement>('input').element.checked ? ' ✓' : ''))
        expect(shown).toEqual(rows)
      }),
    expectDay: (day, meals) =>
      vi.waitFor(() => expect(page.findAll('.day')[day]?.findAll('.meal').map((meal) => meal.text().replace(/\s+/g, ' '))).toEqual(meals)),
  }
}
