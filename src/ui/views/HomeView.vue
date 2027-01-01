<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import AddItemSheet from '../components/AddItemSheet.vue'
import HomeRow from '../components/HomeRow.vue'
import IconButton from '../components/IconButton.vue'
import TopBar from '../components/TopBar.vue'
import { listHome, type ListedHome } from '../../data/home'
import { useByDay } from '../../domain/home'
import { SECTIONS, type Section } from '../../domain/sections'
import { useLiveQuery } from '../useLiveQuery'
import { useToday } from '../useToday'

const items = useLiveQuery(listHome)
const today = useToday()
const isAdding = ref(false)
/** Where an item is in the list. */
interface Spot { section: Section; useBy: string }
/** Items with their details open, and their spot then. They only move once those close, not under people's hands. */
const opened = reactive(new Map<string, Spot>())
const spotOf = (item: ListedHome): Spot => ({ section: item.section, useBy: useByDay(item, item.section) })
/** What to use first is at the top of its section. The items come by name, which settles ties. */
const placed = computed(() =>
  (items.value ?? [])
    .map((item) => ({ item, ...(opened.get(item.ingredientId) ?? spotOf(item)) }))
    .sort((a, b) => (a.useBy < b.useBy ? -1 : a.useBy > b.useBy ? 1 : 0)),
)
const groups = computed(() =>
  SECTIONS
    .map(({ id, title }) => ({ id, title, items: placed.value.filter(({ section }) => section === id).map(({ item }) => item) }))
    .filter((group) => group.items.length),
)

function setOpen(item: ListedHome, isOpen: boolean) {
  if (isOpen) opened.set(item.ingredientId, spotOf(item))
  else opened.delete(item.ingredientId)
}
</script>

<template>
  <TopBar title="Home">
    <template #tools><IconButton icon="add" label="Add food" @click="isAdding = true" /></template>
  </TopBar>
  <template v-for="group in groups" :key="group.id">
    <h2 class="group">{{ group.title }}</h2>
    <ul>
      <HomeRow v-for="item in group.items" :key="item.ingredientId" :item="item" :today="today" @open="(isOpen) => setOpen(item, isOpen)" />
    </ul>
  </template>
  <p v-if="items && !items.length" class="empty">
    Nothing here yet. Add the food you have with the plus. After shopping, open “In the cart” on the shopping list and press the home icon: everything in the cart moves here.
  </p>
  <AddItemSheet v-if="isAdding" home @close="isAdding = false" />
</template>

<style scoped>
.top + .group { margin-top: 0.5rem; }
</style>
