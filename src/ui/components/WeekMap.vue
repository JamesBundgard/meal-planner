<script setup lang="ts">
import { computed } from 'vue'
import { toDay, weekDays } from '../../domain/dates'
import { isAt, placeId, SLOTS, titleOf, type Meal, type Place } from '../../domain/meal'
import { formatDay, formatWeekday } from '../formatDates'
import AppIcon from './AppIcon.vue'

/** All places of a week, to choose one. `current` is the meal that would move. `taken` says what happens to a meal that is in the way. */
const props = defineProps<{ week: string; meals: Meal[]; current?: Meal; taken: 'swaps with' | 'replaces' }>()
const emit = defineEmits<{ pick: [place: Place, inTheWay?: Meal] }>()

const today = toDay(new Date())
const days = computed(() => weekDays(props.week))
const rows = computed(() =>
  SLOTS.map((slot) => ({
    slot,
    cells: days.value.map((date) => {
      const place = { date, slot }
      const there = props.meals.filter(isAt(place))
      const isCurrent = there.some(({ id }) => id === props.current?.id)
      // Other meals make room.
      const inTheWay = slot === 'other' || isCurrent ? undefined : there[0]
      const what = isCurrent ? ', where it is now' : inTheWay ? `, ${props.taken} ${titleOf(inTheWay)}` : there.length ? `, next to ${there.map(titleOf).join(', ')}` : ''
      return { place, inTheWay, isCurrent, isFilled: there.length > 0, label: `${formatWeekday(date)} ${slot}${what}` }
    }),
  })),
)
</script>

<template>
  <div class="map" role="group" aria-label="Places in the week">
    <span />
    <span v-for="date in days" :key="date" class="head" :class="{ today: date === today }" aria-hidden="true">
      {{ formatDay(date, { weekday: 'narrow' }) }}<b>{{ formatDay(date, { day: 'numeric' }) }}</b>
    </span>
    <template v-for="{ slot, cells } in rows" :key="slot">
      <span class="slot" :title="slot"><AppIcon :name="slot" /></span>
      <button
        v-for="{ place, inTheWay, isCurrent, isFilled, label } in cells" :key="placeId(place)" type="button" class="cell" :class="{ filled: isFilled, current: isCurrent }"
        :aria-label="label" :title="label" :aria-current="isCurrent || undefined" :disabled="isCurrent" @click="emit('pick', place, inTheWay)"
      />
    </template>
  </div>
</template>

<style scoped>
.map { display: grid; grid-template-columns: 1.5rem repeat(7, minmax(0, 1fr)); gap: 0.25rem; align-items: center; }
.head { color: var(--muted); font-size: 0.8125rem; line-height: 1.2; text-align: center; }
.head b { display: block; color: var(--text); font-size: 0.9375rem; }
.today, .today b { color: var(--accent); }
.slot { color: var(--muted); }
.slot .icon { display: block; width: 1.25rem; }
.cell { min-width: 0; min-height: 2.75rem; padding: 0; border: 1px solid var(--field-line); border-radius: 0.5rem; background: var(--surface); }
.cell.filled { background: var(--shade); }
.cell.current { border-color: var(--accent); background: var(--accent); opacity: 1; }
</style>
