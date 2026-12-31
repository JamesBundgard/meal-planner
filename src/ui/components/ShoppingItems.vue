<script setup lang="ts">
import { computed } from 'vue'
import { setBought, type ListedItem, type ListedTyped } from '../../data/shopping'
import { keyText } from '../../domain/itemKey'
import { formatAmounts, nameFor } from '../formatAmounts'
import { act } from '../useAction'
import PlannedDetails from './PlannedDetails.vue'
import ShoppingRow from './ShoppingRow.vue'
import TypedItem from './TypedItem.vue'

const props = defineProps<{ items: (ListedItem | ListedTyped)[] }>()

const rows = computed(() =>
  props.items.map((item) => {
    if ('text' in item) return { id: item.id, typed: item, title: item.text, order: item.key.kind === 'ingredient' ? item.key.id : item.text }
    const name = nameFor(item)
    const title = name.charAt(0).toUpperCase() + name.slice(1)
    return { id: `${item.week} ${keyText(item.key)}`, item, title, amount: item.isStaple ? '' : formatAmounts(item.amounts), order: name }
  }).sort((a, b) => a.order.localeCompare(b.order, undefined, { sensitivity: 'base' })),
)
</script>

<template>
  <ul>
    <template v-for="{ id, item, typed, title, amount } in rows" :key="id">
      <TypedItem v-if="typed" :item="typed" />
      <ShoppingRow v-else :id="id" :title="title" :amount="amount" :checked="item.isChecked" :toggle="() => act(() => setBought(item.week, item.key, !item.isChecked))">
        <PlannedDetails :item="item" />
      </ShoppingRow>
    </template>
  </ul>
</template>
