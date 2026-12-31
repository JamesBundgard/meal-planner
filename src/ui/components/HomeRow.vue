<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue'
import { changeHome, removeHome, type ListedHome } from '../../data/home'
import { setSection } from '../../data/shopping'
import { isDay } from '../../domain/dates'
import type { Amount } from '../../domain/units'
import { homeAmount, homeDate } from '../formatHome'
import { sayWithUndo } from '../message'
import { act } from '../useAction'
import AmountControl from './AmountControl.vue'
import AppIcon from './AppIcon.vue'
import IconButton from './IconButton.vue'
import SectionChoice from './SectionChoice.vue'

/** Food at home, with what can be changed about it once it is open. */
const props = defineProps<{ item: ListedHome; today: string }>()
const emit = defineEmits<{ open: [isOpen: boolean] }>()

const open = ref(false)
watch(open, (isOpen) => emit('open', isOpen))
const detailsId = useId()
const id = computed(() => props.item.ingredientId)
const amount = computed(() => homeAmount(props.item))
const date = computed(() => homeDate(props.item, props.today))
const parts = computed((): (Amount | undefined)[] => (props.item.amounts.length ? props.item.amounts : [undefined]))

const saveAmount = (index: number, changed: Amount | undefined) =>
  act(() => changeHome(id.value, { amounts: parts.value.map((part, place) => (place === index ? changed : part)).filter((part) => part !== undefined) }))

/** While people type a year, the browser already gives dates such as the year 202. Those wait. */
function saveDate(event: Event, field: 'added' | 'expires') {
  const { value } = event.target as HTMLInputElement
  if (isDay(value) && (field === 'expires' || value <= props.today)) act(() => changeHome(id.value, { [field]: value }))
  else if (!value && field === 'expires') act(() => changeHome(id.value, { expires: undefined }))
}
/** Shows the stored date again when what people typed is none. */
const showStored = (event: FocusEvent, stored = '') => ((event.target as HTMLInputElement).value = stored)

const remove = ({ name } = props.item) => act(async () => sayWithUndo(`Removed ${name}.`, await removeHome(id.value)))
</script>

<template>
  <li>
    <button type="button" class="food" :aria-expanded="open" :aria-controls="open ? detailsId : undefined" @click="open = !open">
      <AppIcon name="next" />
      <span class="name">{{ item.name }}</span>
      <span v-if="amount" class="amount">{{ amount }}</span>
      <span :class="['date', date.freshness]" :title="date.label"><AppIcon :name="date.icon" /><span aria-hidden="true">{{ date.text }}</span><span class="spoken">{{ date.label }}</span></span>
    </button>
    <div v-if="open" :id="detailsId" class="details">
      <div class="controls">
        <div class="amounts">
          <AmountControl v-for="(part, index) in parts" :key="`${index} of ${parts.length}`" :name="item.name" :amount="part" :save="(changed) => saveAmount(index, changed)" />
        </div>
        <IconButton icon="remove" :label="`Remove ${item.name}`" @click="remove()" />
      </div>
      <label class="day">
        <AppIcon name="expires" /><span>Expires</span>
        <input type="date" :value="item.expires ?? ''" @change="saveDate($event, 'expires')" @blur="showStored($event, item.expires)" />
        <IconButton v-if="item.expires" icon="close" :label="`Clear the expiration date of ${item.name}`" @click.prevent="act(() => changeHome(id, { expires: undefined }))" />
      </label>
      <label class="day">
        <AppIcon name="added" /><span>Added</span>
        <input type="date" :value="item.added" :max="today" @change="saveDate($event, 'added')" @blur="showStored($event, item.added)" />
      </label>
      <SectionChoice :model-value="item.section" @update:model-value="(section) => act(() => setSection({ kind: 'ingredient', id }, section))" />
    </div>
  </li>
</template>

<style scoped>
.food { display: flex; align-items: center; gap: 0.625rem; width: 100%; min-height: 3.25rem; padding: 0.5rem 0.25rem 0.5rem 0.75rem; border: 0; border-radius: 0; background: none; color: inherit; font-weight: 400; text-align: left; }
.food > .icon { width: 1.25rem; color: var(--accent); }
.food[aria-expanded='true'] > .icon { transform: rotate(90deg); }
.name { flex: 1; }
.amount { flex: 0 1 auto; max-width: 35%; font-weight: 600; text-align: right; }
.date { flex: none; display: inline-flex; align-items: center; justify-content: flex-end; gap: 0.25rem; min-width: 4.5rem; color: var(--muted); font-size: 0.875rem; }
.date .icon { width: 1rem; }
.soon { color: var(--warning); font-weight: 600; }
.expired { color: light-dark(#a12b1c, #ff9d8f); font-weight: 600; }
.controls { display: flex; align-items: flex-start; }
.amounts { flex: 1; display: grid; gap: 0.5rem; min-width: 0; }
.day { gap: 0.5rem; min-height: 0; margin-top: 0.5rem; padding: 0; color: var(--muted); font-size: 0.875rem; font-weight: 600; cursor: auto; }
.day .icon { width: 1.25rem; }
/* The fields start where that of the store section does, and leave room for the cross. */
.day > span { flex: none; width: 3.625rem; }
.day input { flex: 1; min-width: 0; max-width: 10.875rem; height: 2.75rem; padding: 0 0.375rem; border: 1px solid var(--field-line); border-radius: 0.625rem; background: var(--surface); color: var(--text); font-size: 1rem; font-weight: 400; }
</style>
