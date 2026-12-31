<script setup lang="ts">
import { computed } from 'vue'
import { checkTyped, setBought, setSection, type ListedItem, type ListedTyped } from '../../data/shopping'
import { convertAmounts, formatAmounts, nameFor } from '../formatAmounts'
import { idOf, isTicked } from '../shoppingItems'
import { act } from '../useAction'
import EquivalentAmounts from './EquivalentAmounts.vue'
import ItemControls from './ItemControls.vue'
import PlannedDetails from './PlannedDetails.vue'
import SectionChoice from './SectionChoice.vue'
import ShoppingRow from './ShoppingRow.vue'

const props = defineProps<{ items: (ListedItem | ListedTyped)[] }>()
/** Says that the details of an item were opened or closed. */
const emit = defineEmits<{ open: [id: string, isOpen: boolean] }>()

const rows = computed(() =>
  props.items.map((item) => {
    const name = nameFor(item)
    // The amount of a staple only matters when someone chose it.
    const isOpenAmount = 'week' in item && item.isStaple && !item.planned
    return { id: idOf(item), item, title: name.charAt(0).toUpperCase() + name.slice(1), amount: isOpenAmount ? '' : formatAmounts(item.amounts) }
  }).sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base' })),
)

const toggle = (item: ListedItem | ListedTyped) =>
  act(() => ('week' in item ? setBought(item.week, item.key, !item.isChecked) : checkTyped(item.id, !item.checked)))
</script>

<template>
  <ul>
    <ShoppingRow
      v-for="{ id, item, title, amount } in rows" :id="id" :key="id" :title="title" :amount="amount" :by-hand="!('week' in item)"
      :checked="isTicked(item)" :toggle="() => toggle(item)" @open="(isOpen) => emit('open', id, isOpen)"
    >
      <ItemControls :item="item" :name="title" />
      <SectionChoice :model-value="item.section" @update:model-value="(section) => act(() => setSection(item.key, section))" />
      <PlannedDetails v-if="'week' in item" :item="item" />
      <dl v-else><EquivalentAmounts :equivalents="convertAmounts(item.amounts)" /></dl>
    </ShoppingRow>
  </ul>
</template>
