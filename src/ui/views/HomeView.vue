<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import AddItemSheet from '../components/AddItemSheet.vue'
import HomeRow from '../components/HomeRow.vue'
import IconButton from '../components/IconButton.vue'
import TopBar from '../components/TopBar.vue'
import { listHome } from '../../data/home'
import { SECTIONS, type Section } from '../../domain/sections'
import { useLiveQuery } from '../useLiveQuery'
import { useToday } from '../useToday'

const items = useLiveQuery(listHome)
const today = useToday()
const isAdding = ref(false)
/** Items with their details open, and their section then. They only move once those close, not under people's hands. */
const opened = reactive(new Map<string, Section>())
const groups = computed(() =>
  SECTIONS
    .map(({ id, title }) => ({ id, title, items: (items.value ?? []).filter((item) => (opened.get(item.ingredientId) ?? item.section) === id) }))
    .filter((group) => group.items.length),
)

function setOpen(id: string, isOpen: boolean, section: Section) {
  if (isOpen) opened.set(id, section)
  else opened.delete(id)
}
</script>

<template>
  <TopBar title="Home">
    <template #tools><IconButton icon="add" label="Add food" @click="isAdding = true" /></template>
  </TopBar>
  <template v-for="group in groups" :key="group.id">
    <h2 class="group">{{ group.title }}</h2>
    <ul>
      <HomeRow v-for="item in group.items" :key="item.ingredientId" :item="item" :today="today" @open="(isOpen) => setOpen(item.ingredientId, isOpen, group.id)" />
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
