<script setup lang="ts">
import { computed, onScopeDispose, ref } from 'vue'
import AppIcon from '../components/AppIcon.vue'
import ShoppingList from '../components/ShoppingList.vue'
import TopBar from '../components/TopBar.vue'
import { addTyped, listTyped, listWeeks, restoreRemoved } from '../../data/shopping'
import { settle } from '../cart'
import { formatDay } from '../formatDates'
import { act } from '../useAction'
import { useLiveQuery } from '../useLiveQuery'

const typed = useLiveQuery(listTyped)
const planned = useLiveQuery(() => listWeeks())
/** Typed items join the first week, so that one walk through the store covers both. */
const lists = computed(() => {
  if (!typed.value || !planned.value) return undefined
  const [first, ...later] = planned.value
  if (!first) return typed.value.length ? [{ week: undefined, items: typed.value, removed: 0 }] : []
  return [{ ...first, items: [...typed.value, ...first.items] }, ...later]
})
const draft = ref('')
onScopeDispose(settle)

async function submit() {
  if (await act(() => addTyped(draft.value))) draft.value = ''
}
</script>

<template>
  <TopBar>
    <h1 class="spoken">Shopping list</h1>
    <form @submit.prevent="submit">
      <input v-model="draft" aria-label="Item to add" placeholder="Add an item" autocomplete="off" enterkeyhint="done" />
      <button class="icon-button" aria-label="Add the item" title="Add the item"><AppIcon name="add" /></button>
    </form>
  </TopBar>
  <ShoppingList v-for="{ week, items, removed } in lists" :key="week ?? ''" :week="week" :items="items" :title="week && `Week of ${formatDay(week, { month: 'short', day: 'numeric' })}`">
    <button v-if="week && removed" type="button" class="secondary" @click="act(() => restoreRemoved(week))">
      Show {{ removed }} removed {{ removed === 1 ? 'item' : 'items' }}
    </button>
  </ShoppingList>
  <p v-if="lists && !lists.length" class="empty">Nothing on the list yet. Add an item, or meals to a week: what they need comes here by itself.</p>
</template>

<style scoped>
form { flex: 1; gap: 0; margin-right: -0.625rem; }
</style>
