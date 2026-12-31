<script setup lang="ts">
import { computed, ref } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import AppIcon from '../components/AppIcon.vue'
import IconButton from '../components/IconButton.vue'
import MealPicker from '../components/MealPicker.vue'
import MealSheet from '../components/MealSheet.vue'
import PlanSave from '../components/PlanSave.vue'
import RecipePicture from '../components/RecipePicture.vue'
import StartNotice from '../components/StartNotice.vue'
import TopBar from '../components/TopBar.vue'
import { listMealsWithCalories, moveMeal, putMeal } from '../../data/meals'
import { addDays, toDay, weekDays, weekFrom } from '../../domain/dates'
import { isAt, placeId, SLOTS, titleOf, type Place } from '../../domain/meal'
import { formatDay, formatWeekday } from '../formatDates'
import { planRandomMeal } from '../randomMeal'
import { act } from '../useAction'
import { useLiveQuery } from '../useLiveQuery'

const route = useRoute()
const today = toDay(new Date())
const week = computed(() => weekFrom(route.query.week))
const meals = useLiveQuery(() => listMealsWithCalories(week.value), week)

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
    meals: (meals.value ?? []).filter((meal) => meal.date === date),
    /** Places with room. "Other" always has room for one more. */
    room: SLOTS.map((slot) => ({ date, slot })).filter((place) => place.slot === 'other' || !meals.value?.some(isAt(place))),
  })),
)

const saving = ref(false)

const picking = ref<Place>()
const openId = ref<string>()
const openMeal = computed(() => meals.value?.find((meal) => meal.id === openId.value))

async function pick(plan: (place: Place) => Promise<unknown>) {
  const place = picking.value
  // The sheet goes at once, so that a second tap can't plan a second meal.
  picking.value = undefined
  if (place) await act(() => plan(place))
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

/** What makes something a place to drop a meal. */
const target = (id: string, place: Place) => ({
  onDragover: (event: DragEvent) => dragOver(event, id),
  onDragleave: () => (overId.value = undefined),
  onDrop: (event: DragEvent) => {
    event.preventDefault()
    drop(place)
  },
})

async function drop(place: Place) {
  const id = draggedId.value
  endDrag()
  if (id) await act(() => moveMeal(id, place))
}
</script>

<template>
  <StartNotice />
  <TopBar>
    <IconButton icon="back" label="Previous week" :to="{ query: { week: addDays(week, -7) } }" />
    <div class="which"><h1>{{ heading }}</h1><small>{{ range }}</small></div>
    <IconButton icon="next" label="Next week" :to="{ query: { week: addDays(week, 7) } }" />
    <template #tools>
      <IconButton icon="save" label="Save week as plan" :disabled="!meals?.length" @click="saving = true" />
      <RouterLink class="button" :to="{ path: '/plans', query: { week } }">Plans</RouterLink>
    </template>
  </TopBar>

  <template v-if="meals">
    <section v-for="day in days" :key="day.date" class="day" :class="{ today: day.date === today }">
      <header>
        <h2>{{ formatDay(day.date, { weekday: 'short' }) }} {{ formatDay(day.date, { day: 'numeric' }) }}<small v-if="day.date === today"> Today</small></h2>
        <IconButton
          v-for="place in day.room" :key="place.slot" class="add" :class="[place.slot, { over: overId === placeId(place) }]" :icon="place.slot"
          :label="`Add ${place.slot} on ${formatWeekday(day.date)}`" @click="picking = place" v-bind="target(placeId(place), place)"
        />
      </header>
      <div
        v-for="meal in day.meals" :key="meal.id" class="meal" :class="{ over: overId === meal.id && draggedId !== meal.id, dragged: draggedId === meal.id }"
        draggable="true" @dragstart="startDrag($event, meal.id)" @dragend="endDrag" v-bind="target(meal.id, meal)"
      >
        <!-- A recipe opens to cook from. Typed text has none, so it opens what can be changed. -->
        <component
          :is="meal.kind === 'recipe' ? RouterLink : 'button'" class="open" draggable="false"
          v-bind="meal.kind === 'recipe' ? { to: `/recipes/${meal.recipeId}?servings=${meal.servings}` } : { type: 'button', onClick: () => (openId = meal.id) }"
        >
          <RecipePicture v-if="meal.kind === 'recipe'" class="thumb" :recipe-id="meal.recipeId" />
          <span>
            <span class="name">{{ titleOf(meal) }}</span>
            <small class="facts">
              <span class="fact"><AppIcon :name="meal.slot" /><span class="spoken">, {{ meal.slot }}</span></span>
              <span v-if="meal.kind === 'recipe'" class="fact"><AppIcon name="people" /><span class="spoken">, serves</span> {{ meal.servings }}</span>
              <span v-if="meal.calories !== undefined" class="fact"><span class="spoken">, </span>{{ meal.calories.toLocaleString() }} cal<span class="spoken"> in total</span></span>
            </small>
          </span>
        </component>
        <IconButton icon="more" :label="`Change ${titleOf(meal)}`" @click="openId = meal.id" />
      </div>
    </section>
  </template>

  <MealPicker
    v-if="picking"
    :title="`${formatWeekday(picking.date)} ${picking.slot}`"
    @pick="(what) => pick((place) => putMeal(place, what))"
    @roll="(search) => pick((place) => planRandomMeal(place, search))"
    @close="picking = undefined"
  />
  <PlanSave v-if="saving" :week="week" @close="saving = false" />
  <MealSheet v-if="openMeal && meals" :meal="openMeal" :meals="meals" :week="week" @close="openId = undefined" />
</template>

<style scoped>
.which { min-width: 0; text-align: center; line-height: 1.2; }
.which small { display: block; font-size: 0.8125rem; white-space: nowrap; }
/* Monday to Friday with a dinner each has to fit on a phone in 360 x 740, above the tabs, also with long names. */
.day { padding-bottom: 0.375rem; }
/* Every icon has its own column, so it is at the same place on every day. */
.day header { display: grid; grid-template-columns: 1fr repeat(4, 2.75rem); align-items: center; }
.day h2 { margin: 0; font-size: 1rem; }
.today h2 { color: var(--accent); }
.add { grid-row: 1; border: 2px solid transparent; color: var(--muted); }
.add .icon { width: 1.25rem; }
.breakfast { grid-column: 2; }
.lunch { grid-column: 3; }
.dinner { grid-column: 4; }
.other { grid-column: 5; }
.meal { display: flex; align-items: center; margin-bottom: 0.25rem; border: 1px solid var(--line); border-radius: 0.625rem; background: var(--surface); }
.meal.dragged { opacity: 0.4; }
.meal.over, .add.over { border-color: var(--accent); box-shadow: 0 0 0 1px var(--accent); }
.open { flex: 1; display: flex; align-items: center; gap: 0.75rem; min-width: 0; min-height: 3.5rem; padding: 0.25rem 0 0.25rem 0.375rem; border: 0; border-radius: inherit; background: none; color: inherit; font-weight: 400; text-align: left; text-decoration: none; }
/* As high as with a name of two lines, so that the days are evenly apart. */
a.open { min-height: 4.125rem; }
button.open { padding-left: 0.75rem; }
.open > span:last-child { min-width: 0; }
.thumb { flex: none; width: 3rem; height: 3rem; }
.name { display: -webkit-box; overflow: hidden; line-height: 1.25; overflow-wrap: anywhere; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2; }
.facts { line-height: 1.25; }
</style>
