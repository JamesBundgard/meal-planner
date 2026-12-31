import { mount, type VueWrapper } from '@vue/test-utils'
import { expect, vi } from 'vitest'
import { createMemoryHistory, type RouterHistory } from 'vue-router'
import App from './App.vue'
import { createAppRouter } from './router'

/** For tests: the whole app, used as people do. The functions wait for what they look for. */
export interface Screen {
  page: VueWrapper
  /** Presses the last button or link whose text or label starts with this, or else has it. An open sheet covers the page. */
  press: (text: string) => Promise<void>
  /** Waits until the shopping list shows exactly these items, over all its weeks. A tick is written as "✓". A folded cart shows none. */
  expectList: (rows: string[]) => Promise<void>
  /** Waits until a day of the week on screen, from Monday, has exactly these meals, such as "Soup, lunch, serves 4". */
  expectDay: (day: number, meals: string[]) => Promise<void>
}

/** A history in memory that knows the page before, as the browser's own does. */
export function createTestHistory(): RouterHistory {
  const history = createMemoryHistory()
  const pages = ['']
  let at = 0
  return {
    ...history,
    get location() { return history.location },
    get state() { return { back: pages[at - 1] || null } },
    push(to, data) {
      pages.splice(++at, Infinity, to)
      history.push(to, data)
    },
    replace(to, data) {
      pages[at] = to
      history.replace(to, data)
    },
    go(delta, triggerListeners) {
      at = Math.min(Math.max(at + delta, 0), pages.length - 1)
      history.go(delta, triggerListeners)
    },
  }
}

export async function openApp(path: string): Promise<Screen> {
  const router = createAppRouter(createTestHistory())
  await router.push(path)
  const page = mount(App, { props: { status: () => null }, global: { plugins: [router] }, attachTo: document.body })
  return {
    page,
    press: (text) =>
      vi.waitFor(async () => {
        const top = page.find('dialog').exists() ? page.get('dialog') : page
        const labels = top.findAll('button, a').map((element) => ({ element, label: element.attributes('aria-label') ?? element.text() }))
        const found = (labels.filter(({ label }) => label.startsWith(text)).at(-1) ?? labels.filter(({ label }) => label.includes(text)).at(-1))?.element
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
      vi.waitFor(() => expect(page.findAll('.day')[day]?.findAll('.meal .open').map((meal) => meal.text().replace(/\s+/g, ' '))).toEqual(meals)),
  }
}
