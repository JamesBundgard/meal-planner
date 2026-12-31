<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { convertTo, stepFrom, UNIT_CHOICES } from '../../domain/chosenAmount'
import { TIMES, type Total } from '../../domain/totals'
import { toText } from '../../domain/toText'
import { parseAmount, type Amount } from '../../domain/units'
import { formatQuantity, shortUnit } from '../formatAmounts'
import IconButton from './IconButton.vue'

/** An amount to press up and down or to type, with its unit. `save` says whether the change was stored. */
const props = defineProps<{
  /** What it is of. */
  name: string
  amount?: Amount
  /** The unit to start with when there is no amount. */
  usualUnit?: string
  /** What is known about how the item's units compare. */
  known?: Total[]
  save: (amount: Amount | undefined) => Promise<boolean>
}>()

// What people see changes at once. The stored amount comes a moment later, and several presses don't wait for it.
const quantity = ref<number>()
const unit = ref('')
let saving = 0
function reset() {
  quantity.value = props.amount?.quantity
  if (props.amount || props.usualUnit !== undefined) unit.value = props.amount ? (props.amount.unit ?? '') : (props.usualUnit ?? '')
}
watch(() => toText([props.amount, props.usualUnit]), () => saving || reset(), { immediate: true })

const units = computed(() => (UNIT_CHOICES.includes(unit.value) ? UNIT_CHOICES : [unit.value, ...UNIT_CHOICES]))
const label = (choice: string) => (choice === '' ? 'no unit' : choice === TIMES ? '×' : shortUnit(choice))
const now = (): Partial<Amount> => ({ quantity: quantity.value, ...(unit.value && { unit: unit.value }) })
const canGoDown = computed(() => stepFrom(now(), -1) !== undefined)

async function change(next: Amount | undefined) {
  quantity.value = next?.quantity
  if (next) unit.value = next.unit ?? ''
  saving++
  const isSaved = await props.save(next)
  saving--
  // Without an amount, the item may go back to the planned one.
  if (!saving && (!isSaved || !next)) reset()
}

function type(event: Event) {
  const field = event.target as HTMLInputElement
  const read = parseAmount(field.value)
  const isAmount = read && !read.rest && !read.unit && read.maxAmount === undefined && read.amount > 0
  if (isAmount) change({ ...now(), quantity: read.amount })
  else if (!field.value.trim() && quantity.value !== undefined) change(undefined)
  // What is no number, or the same one in other words, shows as it was.
  field.value = quantity.value === undefined ? '' : formatQuantity(quantity.value)
}

function choose(event: Event) {
  const wanted = (event.target as HTMLSelectElement).value
  if (quantity.value === undefined) unit.value = wanted
  else change(convertTo({ quantity: quantity.value, unit: unit.value }, wanted, props.known))
}
</script>

<template>
  <div class="amount-control" role="group" :aria-label="`Amount of ${name}`">
    <IconButton icon="less" :label="`Less ${name}`" :disabled="!canGoDown" @click="change(stepFrom(now(), -1))" />
    <input
      :value="quantity === undefined ? '' : formatQuantity(quantity)" :aria-label="`Amount of ${name}`" inputmode="decimal" autocomplete="off" enterkeyhint="done" placeholder="–"
      @focus="($event.target as HTMLInputElement).select()" @change="type" @keydown.enter.prevent="($event.target as HTMLInputElement).blur()"
    />
    <IconButton icon="add" :label="`More ${name}`" @click="change(stepFrom(now(), 1))" />
    <select :value="unit" :aria-label="`Unit of ${name}`" @change="choose">
      <option v-for="choice in units" :key="choice" :value="choice">{{ label(choice) }}</option>
    </select>
  </div>
</template>

<style scoped>
.amount-control { flex: 1; display: flex; align-items: center; min-width: 0; }
input, select { min-width: 0; height: 2.75rem; border: 1px solid var(--field-line); border-radius: 0.625rem; background: var(--surface); color: var(--text); }
input { flex: none; width: 3.25rem; padding: 0 0.125rem; font-weight: 600; text-align: center; }
select { flex: 0 1 7.5rem; margin-right: 0.25rem; padding: 0 0.125rem 0 0.375rem; text-overflow: ellipsis; }
</style>
