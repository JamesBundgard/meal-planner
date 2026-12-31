<script setup lang="ts">
import { computed, onScopeDispose, ref } from 'vue'
import AddItemSheet from '../components/AddItemSheet.vue'
import IconButton from '../components/IconButton.vue'
import ShoppingList from '../components/ShoppingList.vue'
import { listTyped, listWeeks, restoreRemoved } from '../../data/shopping'
import { settle } from '../cart'
import { formatDay } from '../formatDates'
import { act } from '../useAction'
import { useLiveQuery } from '../useLiveQuery'

const typed = useLiveQuery(listTyped)
const planned = useLiveQuery(() => listWeeks())
/** Items added by hand join the first week, so that one walk through the store covers both. There is always one list. */
const lists = computed(() => {
  if (!typed.value || !planned.value) return undefined
  const [first = { week: undefined, items: [], removed: 0 }, ...later] = planned.value
  return [{ ...first, items: [...typed.value, ...first.items] }, ...later]
})
const isAdding = ref(false)
onScopeDispose(settle)
</script>

<template>
  <h1 class="spoken">Shopping list</h1>
  <ShoppingList
    v-for="({ week, items, removed }, index) in lists" :key="index" :week="week" :items="items"
    :title="week && `Week of ${formatDay(week, { month: 'short', day: 'numeric' })}`"
  >
    <template v-if="index === 0" #tools><IconButton icon="add" label="Add an item" @click="isAdding = true" /></template>
    <button v-if="week && removed" type="button" class="secondary" @click="act(() => restoreRemoved(week))">
      Show {{ removed }} removed {{ removed === 1 ? 'item' : 'items' }}
    </button>
    <p v-if="!items.length && !removed" class="empty">Nothing on the list yet. Add an item, or meals to a week: what they need comes here by itself.</p>
  </ShoppingList>
  <AddItemSheet v-if="isAdding" @close="isAdding = false" />
</template>
