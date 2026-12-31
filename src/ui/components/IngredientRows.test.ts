// @vitest-environment happy-dom
import { flushPromises, mount } from '@vue/test-utils'
import { expect, test } from 'vitest'
import { reactive } from 'vue'
import { makeIngredient, type Ingredient, type RecipeIngredient } from '../../domain/ingredient'
import { IngredientIndex, readEntries } from '../../domain/ingredientIndex'
import IngredientRows from './IngredientRows.vue'

const known = ['Onions', 'Rice', 'Salt', 'Pepper'].map((name) => makeIngredient(name, new Set()))
const index = new IngredientIndex(known)

/** The rows inside a form that holds their data, as on the page. */
function open(...lines: string[]) {
  const form = reactive({ entries: lines.flatMap((line) => readEntries(line, index)), created: [] as Ingredient[], aliases: [] as { id: string; alias: string }[] })
  const wrapper = mount(
    { components: { IngredientRows }, setup: () => ({ form, known }), template: '<IngredientRows ref="rows" v-model="form.entries" v-model:created="form.created" v-model:aliases="form.aliases" :known="known" />' },
    { attachTo: document.body },
  )
  const inputs = () => wrapper.findAll<HTMLInputElement>('input.text')
  return {
    form,
    wrapper,
    inputs,
    texts: () => inputs().map(({ element }) => element.value),
    ids: () => (form.entries as RecipeIngredient[]).map(({ ingredientId }) => ingredientId),
    finish: () => (wrapper.vm.$refs.rows as { finish: () => void }).finish(),
    button: (name: string) => wrapper.findAll('button').find((button) => button.text() === name || button.attributes('aria-label') === name)!,
  }
}

test('Enter reads the line, and goes on in a new row', async () => {
  const { form, inputs, texts } = open()
  await inputs()[0]!.setValue('2 onions, chopped')
  await inputs()[0]!.trigger('keydown.enter')
  await flushPromises()
  expect(form.entries).toMatchObject([{ ingredientId: 'onions', amount: { quantity: 2 }, preparation: 'chopped' }])
  expect(texts()).toEqual(['2 onions, chopped', ''])
  expect(document.activeElement).toBe(inputs()[1]!.element)
})

test('a line with two ingredients becomes two rows, and an emptied one goes', async () => {
  const { inputs, texts, ids } = open('1 onion', '1 cup rice')
  await inputs()[0]!.setValue('Salt and pepper')
  await inputs()[0]!.trigger('change')
  expect(ids()).toEqual(['salt', 'pepper', 'rice'])
  await inputs()[1]!.setValue(' ')
  await inputs()[1]!.trigger('change')
  expect(texts()).toEqual(['Salt', '1 cup rice', ''])
})

test('moving and removing rows keeps what is being typed in the others', async () => {
  const { inputs, texts, button } = open('1 onion', '1 cup rice', '1 teaspoon salt')
  await inputs()[0]!.setValue('3 onions')
  await button('Details of ingredient 3').trigger('click')
  await button('Move up').trigger('click')
  expect(texts()).toEqual(['3 onions', '1 teaspoon salt', '1 cup rice', ''])
  // The details moved along with their row.
  expect(button('Details of ingredient 2').attributes('aria-expanded')).toBe('true')
  await button('Remove').trigger('click')
  expect(texts()).toEqual(['3 onions', '1 cup rice', ''])
})

test('text that is still being typed is read before saving', async () => {
  const { form, inputs, finish } = open('1 onion')
  await inputs()[0]!.setValue('4 onions')
  await inputs()[1]!.setValue('1 cup rice')
  finish()
  expect(form.entries.map(({ text, amount }) => [text, amount?.quantity])).toEqual([['4 onions', 4], ['1 cup rice', 1]])
})

test('several pasted lines become rows', async () => {
  const { inputs, texts } = open('1 onion')
  await inputs()[1]!.trigger('paste', { clipboardData: { getData: () => '1 cup rice\n\nSalt\r\n' } })
  expect(texts()).toEqual(['1 onion', '1 cup rice', 'Salt', ''])
})

test('marks a line that is not in the ingredient list', () => {
  expect(open('1 zorb', '1 onion').wrapper.findAll('.error').map((mark) => mark.text())).toEqual(['Not in your ingredient list.'])
})
