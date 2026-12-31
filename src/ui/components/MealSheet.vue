<script setup lang="ts">
import { computed } from 'vue'
import { moveMeal, removeMeal, setMealServings } from '../../data/meals'
import { weekDays } from '../../domain/dates'
import { isAt, placeId, SLOTS, titleOf, type Meal } from '../../domain/meal'
import { formatWeekday } from '../formatDates'
import { act } from '../useAction'
import { count } from '../words'
import AppSheet from './AppSheet.vue'
import ServingsStepper from './ServingsStepper.vue'

const props = defineProps<{ meal: Meal; meals: Meal[]; week: string }>()
const emit = defineEmits<{ close: [] }>()

const servings = computed({
  get: () => (props.meal.kind === 'recipe' ? props.meal.servings : 1),
  set: (value) => void act(() => setMealServings(props.meal.id, value)),
})
const places = computed(() =>
  weekDays(props.week).map((date) => ({
    day: formatWeekday(date),
    slots: SLOTS.map((slot) => {
      const place = { date, slot }
      // Other meals make room.
      const other = slot === 'other' ? undefined : props.meals.find(isAt(place))
      return { ...place, id: placeId(place), swap: other && other.id !== props.meal.id ? ` (swap with ${titleOf(other)})` : '' }
    }),
  })),
)

async function move(event: Event) {
  const id = (event.target as HTMLSelectElement).value
  const place = places.value.flatMap(({ slots }) => slots).find((slot) => slot.id === id)
  if (place) await act(() => moveMeal(props.meal.id, place))
  emit('close')
}

async function remove() {
  await act(() => removeMeal(props.meal.id))
  emit('close')
}
</script>

<template>
  <AppSheet :title="titleOf(meal)" @close="emit('close')">
    <div class="stack">
      <ServingsStepper v-if="meal.kind === 'recipe'" v-model="servings" :label="count(servings, 'serving')" />
      <label>
        Move to
        <select class="field" :value="placeId(meal)" @change="move">
          <optgroup v-for="place in places" :key="place.day" :label="place.day">
            <option v-for="slot in place.slots" :key="slot.id" :value="slot.id">{{ place.day }} {{ slot.slot }}{{ slot.swap }}</option>
          </optgroup>
        </select>
      </label>
      <div class="actions">
        <RouterLink v-if="meal.kind === 'recipe'" class="button" :to="`/recipes/${meal.recipeId}?servings=${servings}`">View recipe</RouterLink>
        <button type="button" class="secondary" @click="remove">Remove</button>
      </div>
    </div>
  </AppSheet>
</template>
