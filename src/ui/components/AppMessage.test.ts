// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { nextTick } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import { endMessage, say } from '../message'
import AppMessage from './AppMessage.vue'

const action = { icon: 'random', label: 'Again', run: () => {} } as const
const open = () => mount(AppMessage, { global: { plugins: [createRouter({ history: createMemoryHistory(), routes: [{ path: '/', component: AppMessage }] })] } })
let page: ReturnType<typeof open>
const wait = async (time: number) => {
  await vi.advanceTimersByTimeAsync(time)
  await nextTick()
}

beforeEach(() => {
  vi.useFakeTimers()
  page = open()
})
afterEach(() => {
  endMessage()
  page.unmount()
  vi.useRealTimers()
})

test('a message goes after 4 seconds, and one with an action after 8', async () => {
  say('Saved')
  await wait(3900)
  expect(page.text()).toBe('Saved')
  await wait(200)
  expect(page.text()).toBe('')

  say('First', action)
  await wait(7900)
  // The next one starts the time again.
  say('Second', action)
  await wait(7900)
  expect(page.text()).toBe('Second')
  await wait(200)
  expect(page.text()).toBe('')
  expect(page.find('button').exists()).toBe(false)
})

test('a message stays while the mouse is on it', async () => {
  say('First', action)
  await nextTick()
  await page.trigger('pointerenter')
  await wait(20000)
  say('Second', action)
  await wait(20000)
  expect(page.text()).toBe('Second')
  await page.trigger('pointerleave')
  await wait(8100)
  expect(page.text()).toBe('')
})
