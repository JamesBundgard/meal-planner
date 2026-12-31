<script setup lang="ts">
import { computed, ref } from 'vue'
import ShoppingItems from '../components/ShoppingItems.vue'
import { addTyped, clearChecked, listTyped, listWeeks, restoreRemoved, type ListedItem, type ListedTyped } from '../../data/shopping'
import { formatDay } from '../formatDates'
import { act } from '../useAction'
import { SECTIONS } from '../../domain/sections'
import { useLiveQuery } from '../useLiveQuery'

const typed = useLiveQuery(listTyped)
const planned = useLiveQuery(() => listWeeks())
const bySection = (list: (ListedItem | ListedTyped)[]) =>
  SECTIONS.map(({ id, title }) => ({ title, items: list.filter(({ section }) => section === id) })).filter(({ items }) => items.length)

const weeks = computed(() =>
  planned.value
    // Typed items join the first week, so that one walk through the store covers both.
    ?.map((group, index) => ({
      ...group,
      title: `Week of ${formatDay(group.week, { month: 'short', day: 'numeric' })}`,
      sections: bySection([...(index ? [] : (typed.value ?? [])), ...group.items.filter((item) => !item.isStaple)]),
      staples: group.items.filter((item) => item.isStaple),
    })),
)
const hasChecked = computed(() =>
  typed.value?.some(({ checked }) => checked) || planned.value?.some((group) => group.items.some(({ isChecked }) => isChecked)),
)
const draft = ref('')

async function submit() {
  if (await act(() => addTyped(draft.value))) draft.value = ''
}
</script>

<template>
  <h1>Shopping list</h1>
  <form @submit.prevent="submit">
    <input v-model="draft" aria-label="Item to add" placeholder="Add an item" autocomplete="off" enterkeyhint="done" />
    <button>Add</button>
  </form>
  <template v-if="typed && weeks">
    <template v-if="!weeks.length">
      <template v-for="{ title, items } in bySection(typed)" :key="title">
        <h2 class="group">{{ title }}</h2>
        <ShoppingItems :items="items" />
      </template>
    </template>
    <section v-for="group in weeks" :key="group.week">
      <h2>{{ group.title }}</h2>
      <template v-for="{ title, items } in group.sections" :key="title">
        <h3 class="group">{{ title }}</h3>
        <ShoppingItems :items="items" />
      </template>
      <template v-if="group.staples.length">
        <h3 class="group">Staples to check at home</h3>
        <ShoppingItems :items="group.staples" />
      </template>
      <button v-if="group.removed" type="button" class="secondary" @click="act(() => restoreRemoved(group.week))">
        Show {{ group.removed }} removed {{ group.removed === 1 ? 'item' : 'items' }}
      </button>
    </section>
    <p v-if="!typed.length && !weeks.length" class="empty">Nothing on the list yet. Add an item, or meals to a week: what they need comes here by itself.</p>
  </template>
  <button v-if="hasChecked" class="secondary" @click="act(() => clearChecked())">Remove checked items</button>
</template>
