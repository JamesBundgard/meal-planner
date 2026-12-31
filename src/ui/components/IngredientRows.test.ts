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
  const button = (label: string) => {
    const buttons = wrapper.findAll('button').map((element) => ({ element, label: element.attributes('aria-label') ?? element.text() }))
    return (buttons.find((found) => found.label === label) ?? buttons.find((found) => found.label.startsWith(label)))?.element
  }
  return {
    form,
    wrapper,
    button,
    press: async (label: string) => {
      await button(label)!.trigger('click')
      await flushPromises()
    },
    /** The text fields: lines that wait for something, and the empty one at the end. */
    inputs: () => wrapper.findAll<HTMLInputElement>('input.text'),
    type: async (text: string, row = -1) => {
      const input = wrapper.findAll<HTMLInputElement>('input.text').at(row)!
      await input.setValue(text)
      await input.trigger('keydown.enter')
      await flushPromises()
    },
    /** What each row shows, with "!" for one that waits. */
    shown: () => wrapper.findAll('ul > li').slice(0, -1).map((row) => {
      const typed = row.find<HTMLInputElement>('input.text')
      return typed.exists() ? `! ${typed.element.value}` : `${row.get('.name').text()} | ${row.get('.amount').text()}`
    }),
    field: (label: string) => wrapper.findAll('label').find((found) => found.text().startsWith(label))!.find('input, select'),
    texts: () => (form.entries as RecipeIngredient[]).map(({ text }) => text),
    finish: () => (wrapper.vm.$refs.rows as { finish: () => boolean }).finish(),
  }
}

test('a known ingredient becomes a row with its name, amount and pencil, and the next line is ready', async () => {
  const { form, type, shown, inputs, button } = open()
  await type('2 onions, chopped')
  await type('rice 2 cups')
  await type('salt')
  expect(form.entries).toMatchObject([{ ingredientId: 'onions', amount: { quantity: 2 } }, { text: '2 cups rice', ingredientId: 'rice' }, { ingredientId: 'salt' }])
  expect(shown()).toEqual(['Onionschopped | 2', 'Rice | 2 cups', 'Salt | '])
  expect(button('Edit Rice')).toBeDefined()
  expect(inputs()).toHaveLength(1)
  expect(document.activeElement).toBe(inputs()[0]!.element)
})

test('an unknown ingredient gets a red icon, which opens the part to add it with what was read', async () => {
  const { form, type, shown, button, press, field, wrapper } = open()
  await type('2 cups zorb, sliced')
  expect(shown()).toEqual(['! 2 cups zorb, sliced'])
  await press('Not an ingredient yet: zorb. Add it')
  expect(wrapper.get<HTMLInputElement>('.amount-control input').element.value).toBe('2')
  expect(wrapper.get<HTMLSelectElement>('.amount-control select').element.value).toBe('cup')
  expect(field('Preparation').element).toHaveProperty('value', 'sliced')
  await press('More zorb')
  await field('Store section').setValue('dairy')
  expect(form.created).toEqual([])
  await press('Add zorb to the recipe')
  expect(form.created).toMatchObject([{ id: 'zorb', name: 'Zorb', section: 'dairy' }])
  expect(form.entries).toMatchObject([{ text: '2¼ cups zorb, sliced', ingredientId: 'zorb', amount: { quantity: 2.25, unit: 'cup' } }])
  expect(shown()).toEqual(['Zorbsliced | 2¼ cups'])
  expect(document.activeElement).toBe(button('Edit Zorb')!.element)
})

test('the same new name on two lines makes one ingredient', async () => {
  const { form, type, press, shown } = open()
  await type('1 zorb')
  await type('zorbs 3, diced')
  await press('Not an ingredient yet')
  await press('Add zorb to the recipe')
  expect(form.created).toHaveLength(1)
  expect(shown()).toEqual(['Zorb | 1', 'Zorbdiced | 3'])
})

test('a slip of the finger is corrected with one press on a suggestion, and is not remembered', async () => {
  const { form, type, press, texts } = open()
  await type('2 onoins, chopped')
  await press('Not an ingredient yet')
  await press('Onions')
  await press('Add Onions to the recipe')
  expect(texts()).toEqual(['2 onions, chopped'])
  expect(form).toMatchObject({ created: [], aliases: [], entries: [{ ingredientId: 'onions' }] })
})

test('another word for a known ingredient stays in the line, and finds it from then on', async () => {
  const { form, type, press, field, texts } = open()
  await type('1 cup zorb')
  await press('Not an ingredient yet')
  await field('Ingredient').setValue('rice')
  await press('Add rice to the recipe')
  await type('3 cups zorb')
  expect(texts()).toEqual(['1 cup zorb', '3 cups zorb'])
  expect(form.aliases).toEqual([{ id: 'rice', alias: 'zorb' }])
  expect(form.entries.map(({ ingredientId }) => ingredientId)).toEqual(['rice', 'rice'])
})

test('correcting the text to a known ingredient closes its part, and keeps what was set there', async () => {
  const { type, press, field, wrapper, texts, inputs, shown } = open()
  await type('2 cups zorb')
  await press('Not an ingredient yet')
  await press('More zorb')
  await field('Preparation').setValue('rinsed')
  await wrapper.get('[aria-label="New substitution"]').setValue('1 onion')
  await type('2 cups rice', 0)
  expect(wrapper.find('.editor').exists()).toBe(false)
  expect(texts()).toEqual(['2¼ cups rice, rinsed'])
  expect(shown()).toEqual(['Ricerinsed · or 1 onion | 2¼ cups'])
  expect(document.activeElement).toBe(inputs()[0]!.element)
})

test('a new amount in the corrected text wins', async () => {
  const { type, press, texts, wrapper } = open()
  await type('2 cups zorb')
  await press('Not an ingredient yet')
  await press('More zorb')
  await type('5 cups rice', 0)
  expect(texts()).toEqual(['5 cups rice'])
  expect(wrapper.find('.editor').exists()).toBe(false)
})

test('text that still fits nothing keeps its part open, with the new name and what was set', async () => {
  const { type, press, field, wrapper, form } = open()
  await type('2 cups zorb')
  await press('Not an ingredient yet')
  await press('More zorb')
  await field('Preparation').setValue('rinsed')
  await type('2 cups zorp', 0)
  expect(field('Ingredient').element).toHaveProperty('value', 'zorp')
  expect(field('Preparation').element).toHaveProperty('value', 'rinsed')
  expect(wrapper.get<HTMLInputElement>('.amount-control input').element.value).toBe('2¼')
  await press('Add zorp to the recipe')
  expect(form).toMatchObject({ created: [{ id: 'zorp' }], aliases: [], entries: [{ text: '2¼ cups zorp, rinsed' }] })
})

test('a press in the part right after correcting the text counts for the corrected line', async () => {
  const { type, press, inputs, button, form, texts, wrapper, shown } = open()
  /** Presses a button while the cursor is still in the text, as people do. */
  const leaveTo = async (text: string, label: string) => {
    inputs()[0]!.element.focus()
    await inputs()[0]!.setValue(text)
    ;(button(label)!.element as HTMLElement).focus()
    await flushPromises()
    await press(label)
  }
  await type('2 cups zorb')
  await press('Not an ingredient yet')
  await leaveTo('2 cups rice', 'Add zorb to the recipe')
  expect(form).toMatchObject({ created: [], aliases: [] })
  expect(texts()).toEqual(['2 cups rice'])
  expect(wrapper.find('.editor').exists()).toBe(false)

  await type('1 zorb')
  await press('Not an ingredient yet')
  await leaveTo('1 onion', 'Remove zorb')
  expect(texts()).toEqual(['2 cups rice'])

  // The part is gone when the text became two ingredients.
  await type('1 zorb')
  await press('Not an ingredient yet')
  await leaveTo('salt and pepper', 'Add zorb to the recipe')
  expect(shown()).toEqual(['Rice | 2 cups', 'Salt | ', 'Pepper | '])
  expect(form.created).toEqual([])
})

test('leaving the corrected text for its red icon goes to the pencil', async () => {
  const { type, inputs, button } = open()
  await type('1 zorb')
  inputs()[0]!.element.focus()
  await inputs()[0]!.setValue('1 onion')
  ;(button('Not an ingredient yet')!.element as HTMLElement).focus()
  await flushPromises()
  expect(document.activeElement).toBe(button('Edit Onions')!.element)
})

test('the trash drops a line that was not accepted', async () => {
  const { form, type, press, shown, inputs } = open('1 onion')
  await type('1 zorb')
  await press('Not an ingredient yet')
  await press('Remove zorb')
  expect(shown()).toEqual(['Onions | 1'])
  expect(form.created).toEqual([])
  expect(document.activeElement).toBe(inputs()[0]!.element)
})

test('the pencil changes a line when that is accepted, and not when it is closed', async () => {
  const { press, field, texts, shown, form } = open('1 onion, chopped', '1 cup rice')
  const before = JSON.stringify(form)
  await press('Edit Onions')
  await press('More Onions')
  await field('Preparation').setValue('sliced')
  await press('Edit Onions')
  expect(JSON.stringify(form)).toBe(before)
  await press('Edit Onions')
  await press('More Onions')
  await field('Preparation').setValue('sliced')
  await press('Accept Onions')
  expect(texts()).toEqual(['2 onions, sliced', '1 cup rice'])
  expect(shown()).toEqual(['Onionssliced | 2', 'Rice | 1 cup'])
  await press('Edit Rice')
  await press('Accept Rice')
  expect(texts()).toEqual(['2 onions, sliced', '1 cup rice'])
  await press('Edit Onions')
  await press('Remove Onions')
  expect(texts()).toEqual(['1 cup rice'])
})

test('the pencil can put another ingredient in place, also a new one', async () => {
  const { press, field, form } = open('2 onions, chopped')
  await press('Edit Onions')
  await field('Ingredient').setValue('Zorb')
  await press('Accept Zorb')
  expect(form).toMatchObject({ created: [{ id: 'zorb' }], aliases: [], entries: [{ text: '2 zorbs, chopped', ingredientId: 'zorb', preparation: 'chopped' }] })
})

test('substitutions belong to what is accepted', async () => {
  const { press, wrapper, form, shown } = open('1 onion')
  await press('Edit Onions')
  await wrapper.get('[aria-label="New substitution"]').setValue('2 cups rice (milder)')
  await press('Accept Onions')
  expect(form.entries).toMatchObject([{ text: '1 onion', substitutions: [{ text: '2 cups rice', ingredientId: 'rice', note: 'milder' }] }])
  expect(shown()).toEqual(['Onionsor 2 cups rice | 1'])
})

test('a line with two ingredients becomes two rows, and an emptied one goes', async () => {
  const { type, shown } = open('1 cup rice')
  await type('Salt and pepper')
  await type('1 zorb')
  expect(shown()).toEqual(['Rice | 1 cup', 'Salt | ', 'Pepper | ', '! 1 zorb'])
  await type(' ', 0)
  expect(shown()).toEqual(['Rice | 1 cup', 'Salt | ', 'Pepper | '])
})

test('moving a row keeps it open, and what is being typed', async () => {
  const { inputs, press, shown, button } = open('1 onion', '1 cup rice')
  await inputs()[0]!.setValue('3 zorbs')
  await inputs()[0]!.trigger('focusout')
  await press('Edit Rice')
  await press('Move up Rice')
  expect(shown()).toEqual(['Rice | 1 cup', 'Onions | 1', '! 3 zorbs'])
  expect(button('Edit Rice')!.attributes('aria-expanded')).toBe('true')
})

test('several pasted lines become rows', async () => {
  const { inputs, shown } = open('1 onion')
  await inputs()[0]!.trigger('paste', { clipboardData: { getData: () => '1 cup rice\n\nzorb 200 g\r\n' } })
  expect(shown()).toEqual(['Onions | 1', 'Rice | 1 cup', '! 200 g zorb'])
})

test('before saving, what is typed or open is taken in, and a line that waits stops it', async () => {
  const { inputs, finish, texts, press, form, wrapper } = open('1 onion')
  await inputs()[0]!.setValue('1 cup rice')
  await press('Edit Onions')
  await press('More Onions')
  expect(finish()).toBe(true)
  await flushPromises()
  expect(texts()).toEqual(['2 onions', '1 cup rice'])
  await inputs().at(-1)!.setValue('1 zorb')
  expect(finish()).toBe(false)
  await flushPromises()
  expect(wrapper.get('[role=alert]').text()).toContain('“zorb” is not in your ingredients yet')
  expect(document.activeElement!.getAttribute('aria-label')).toContain('Not an ingredient yet: zorb')
  expect(form.created).toEqual([])
})

test('a line that the recipe already had without an ingredient shows it, but stops nothing', () => {
  const { button, finish, shown } = open('1 zorb', '2 cups water')
  expect(shown()).toEqual(['zorb | 1', 'water | 2 cups'])
  expect(button('Not an ingredient yet: zorb')).toBeDefined()
  expect(button('Edit water')).toBeDefined()
  expect(finish()).toBe(true)
})
