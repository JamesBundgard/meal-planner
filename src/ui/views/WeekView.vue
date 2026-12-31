<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import MealPicker from '../components/MealPicker.vue'
import MealSheet from '../components/MealSheet.vue'
import PlanSave from '../components/PlanSave.vue'
import RecipePicture from '../components/RecipePicture.vue'
import StartNotice from '../components/StartNotice.vue'
import { listMeals, moveMeal, putMeal } from '../../data/meals'
import { addDays, toDay, weekDays, weekFrom } from '../../domain/dates'
import { isAt, placeId, SLOTS, titleOf, type Meal, type Place } from '../../domain/meal'
import type { Recipe } from '../../domain/recipe'
import { formatDay, formatWeekday } from '../formatDates'
import { act } from '../useAction'
import { useLiveQuery } from '../useLiveQuery'

const route = useRoute()
const today = toDay(new Date())
const week = computed(() => weekFrom(route.query.week))
const meals = useLiveQuery(() => listMeals(week.value), week)

const heading = computed(() => {
  const offset = [-7, 0, 7].find((days) => addDays(weekFrom(undefined), days) === week.value)
  return offset === undefined ? 'Week' : { '-7': 'Last week', 0: 'This week', 7: 'Next week' }[offset]
})
const range = computed(() => {
  const short = { month: 'short', day: 'numeric' } as const
  return `${formatDay(week.value, short)} – ${formatDay(addDays(week.value, 6), short)}`
})
const days = computed(() =>
  weekDays(week.value).map((date) => ({
    date,
    /** The one meal of each slot, or room for it. Then the other meals, which always have room for one more. */
    places: SLOTS.flatMap((slot): { id: string; place: Place; meal?: Meal }[] => {
      const place = { date, slot }
      const own = (meals.value ?? []).filter(isAt(place)).map((meal) => ({ id: meal.id, place, meal }))
      return own.length && slot !== 'other' ? own : [...own, { id: placeId(place), place }]
    }),
  })),
)

const saving = ref(false)
const saved = ref('')
watch(week, () => (saved.value = ''))

const picking = ref<Place>()
const openId = ref<string>()
const openMeal = computed(() => meals.value?.find((meal) => meal.id === openId.value))

async function pick(what: Recipe | string) {
  const place = picking.value
  if (place) await act(() => putMeal(place, what))
  picking.value = undefined
}

const draggedId = ref<string>()
const overId = ref<string>()

function startDrag(event: DragEvent, id: string) {
  draggedId.value = id
  event.dataTransfer?.setData('text/plain', id)
  if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move'
}

function dragOver(event: DragEvent, id: string) {
  if (!draggedId.value) return
  event.preventDefault()
  overId.value = id
}

function endDrag() {
  draggedId.value = undefined
  overId.value = undefined
}

async function drop(place: Place) {
  const id = draggedId.value
  endDrag()
  if (id) await act(() => moveMeal(id, place))
}
</script>

<template>
  <StartNotice />
  <header class="bar">
    <h1>{{ heading }}</h1>
    <RouterLink class="button" :to="{ path: '/collections', query: { week } }">Use plan</RouterLink>
  </header>
  <div class="week">
    <RouterLink class="button secondary" aria-label="Previous week" :to="{ query: { week: addDays(week, -7) } }">‹</RouterLink>
    <span>{{ range }}</span>
    <RouterLink class="button secondary" aria-label="Next week" :to="{ query: { week: addDays(week, 7) } }">›</RouterLink>
  </div>

  <button type="button" class="secondary" :disabled="!meals?.length" @click="saving = true">Save week as plan</button>
  <p v-if="saved" role="status">Saved this week as the plan “{{ saved }}”.</p>

  <template v-if="meals">
    <section v-for="day in days" :key="day.date" class="day" :class="{ today: day.date === today, dragging: draggedId }">
      <h2>{{ formatDay(day.date, { weekday: 'long', month: 'short', day: 'numeric' }) }}<small v-if="day.date === today"> Today</small></h2>
      <div class="places">
        <template v-for="{ id, place, meal } in day.places" :key="id">
          <button
            v-if="meal"
            type="button"
            class="meal"
            :class="{ over: overId === id && draggedId !== id, dragged: draggedId === id }"
            draggable="true"
            @click="openId = id"
            @dragstart="startDrag($event, id)"
            @dragend="endDrag"
            @dragover="dragOver($event, id)"
            @dragleave="overId = undefined"
            @drop.prevent="drop(place)"
          >
            <RecipePicture v-if="meal.kind === 'recipe'" class="thumb" :recipe-id="meal.recipeId" />
            <span>
              <small>{{ place.slot }}<template v-if="meal.kind === 'recipe'">, serves {{ meal.servings }}</template></small>
              {{ titleOf(meal) }}
            </span>
          </button>
          <button
            v-else
            type="button"
            class="add"
            :class="{ over: overId === id, extra: place.slot === 'other' }"
            :aria-label="`Add ${place.slot} on ${formatWeekday(day.date)}`"
            @click="picking = place"
            @dragover="dragOver($event, id)"
            @dragleave="overId = undefined"
            @drop.prevent="drop(place)"
          >
            + {{ place.slot }}
          </button>
        </template>
      </div>
    </section>
  </template>

  <MealPicker
    v-if="picking"
    :title="`${formatWeekday(picking.date)} ${picking.slot}`"
    @pick="pick"
    @close="picking = undefined"
  />
  <PlanSave v-if="saving" :week="week" @saved="saved = $event" @close="saving = false" />
  <MealSheet v-if="openMeal && meals" :meal="openMeal" :meals="meals" :week="week" @close="openId = undefined" />
</template>
