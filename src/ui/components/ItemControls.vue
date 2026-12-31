<script setup lang="ts">
import { computed } from 'vue'
import { removeTyped, setOwnAmounts, setStaple, setTypedAmount, takeOff, type ListedItem, type ListedTyped } from '../../data/shopping'
import { toParts } from '../../domain/chosenAmount'
import type { Amount } from '../../domain/units'
import { act } from '../useAction'
import AmountControl from './AmountControl.vue'
import IconButton from './IconButton.vue'

/** What can be changed about an item: how much of it, whether it is a staple, and whether it is on the list. */
const props = defineProps<{ item: ListedItem | ListedTyped; name: string }>()

/** Amounts that don't add up, such as a pound and two large ones, each have a line of their own. */
const parts = computed((): (Amount | undefined)[] => {
  if (props.item.key.kind === 'missing') return []
  const known = toParts(props.item.amounts)
  return known.length ? known : [undefined]
})
const known = computed(() => ('week' in props.item ? (props.item.planned ?? props.item.amounts) : []))

function save(index: number, amount: Amount | undefined) {
  const { item } = props
  if (!('week' in item)) return act(() => setTypedAmount(item.id, amount))
  return act(() => setOwnAmounts(item.week, item.key, parts.value.map((part, place) => (place === index ? amount : part)).filter((part) => part !== undefined)))
}

const remove = ({ item } = props) => act(() => ('week' in item ? takeOff(item.week, item.key) : removeTyped(item.id)))
</script>

<template>
  <div class="controls">
    <div class="amounts">
      <AmountControl v-for="(part, index) in parts" :key="`${index} of ${parts.length}`" :name="name" :amount="part" :known="known" :save="(amount) => save(index, amount)" />
    </div>
    <IconButton icon="staple" :label="`${name}: ${item.isStaple ? 'a staple' : 'not a staple'}`" :aria-pressed="item.isStaple" @click="act(() => setStaple(item.key, !item.isStaple))" />
    <IconButton icon="remove" :label="`Remove ${name}`" @click="remove()" />
  </div>
</template>

<style scoped>
.controls { display: flex; align-items: flex-start; }
.amounts { flex: 1; display: grid; gap: 0.5rem; min-width: 0; }
</style>
