<script setup lang="ts">
import { ref } from 'vue'
import { listMeals, putMeal } from '../../data/meals'
import { addDays, weekFrom } from '../../domain/dates'
import { titleOf, type Meal, type Place } from '../../domain/meal'
import type { Recipe } from '../../domain/recipe'
import { ask } from '../ask'
import { formatDay, formatWeek, formatWeekday } from '../formatDates'
import { say } from '../message'
import { act } from '../useAction'
import { useLiveQuery } from '../useLiveQuery'
import AppSheet from './AppSheet.vue'
import IconButton from './IconButton.vue'
import WeekMap from './WeekMap.vue'

/** Adds a recipe to a week, for these servings. */
const props = defineProps<{ recipe: Recipe; servings: number }>()
const emit = defineEmits<{ close: [] }>()

const week = ref(weekFrom(undefined))
const meals = useLiveQuery(() => listMeals(week.value), week)

async function add(place: Place, inTheWay?: Meal) {
  const where = `${formatWeekday(place.date)} ${place.slot}`
  if (inTheWay && !(await ask(`Replace ${titleOf(inTheWay)} as the ${place.slot} on ${formatWeekday(place.date)}?`, 'Replace'))) return
  if (await act(() => putMeal(place, props.recipe, props.servings))) say(`Added to ${where}, ${formatDay(place.date, { month: 'short', day: 'numeric' })}.`)
  emit('close')
}
</script>

<template>
  <AppSheet title="Add to week" @close="emit('close')">
    <div class="line-of">
      <IconButton icon="back" label="Previous week" @click="week = addDays(week, -7)" />
      {{ formatWeek(week) }}
      <IconButton icon="next" label="Next week" @click="week = addDays(week, 7)" />
    </div>
    <WeekMap :week="week" :meals="meals ?? []" taken="replaces" @pick="add" />
  </AppSheet>
</template>

<style scoped>
.line-of { display: flex; align-items: center; justify-content: space-between; margin-bottom: 0.5rem; }
</style>
