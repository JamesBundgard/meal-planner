<script setup lang="ts">
import { computed } from 'vue'
import { moveMeal, removeMeal, setMealServings } from '../../data/meals'
import { titleOf, type Meal } from '../../domain/meal'
import { act } from '../useAction'
import { count } from '../words'
import AppSheet from './AppSheet.vue'
import IconButton from './IconButton.vue'
import ServingsStepper from './ServingsStepper.vue'
import WeekMap from './WeekMap.vue'

const props = defineProps<{ meal: Meal; meals: Meal[]; week: string }>()
const emit = defineEmits<{ close: [] }>()

const servings = computed({
  get: () => (props.meal.kind === 'recipe' ? props.meal.servings : 1),
  set: (value) => void act(() => setMealServings(props.meal.id, value)),
})

async function finish(action: () => Promise<void>) {
  await act(action)
  emit('close')
}
</script>

<template>
  <AppSheet :title="titleOf(meal)" @close="emit('close')">
    <div class="line-of">
      <ServingsStepper v-if="meal.kind === 'recipe'" v-model="servings" :label="count(servings, 'serving')" />
      <IconButton icon="remove" :label="`Remove ${titleOf(meal)}`" @click="finish(() => removeMeal(meal.id))" />
    </div>
    <h3>Move to</h3>
    <WeekMap :week="week" :meals="meals" :current="meal" taken="swaps with" @pick="(place) => finish(() => moveMeal(meal.id, place))" />
  </AppSheet>
</template>

<style scoped>
.line-of { display: flex; align-items: center; justify-content: space-between; }
h3 { margin: 1rem 0 0.5rem; font-size: 1rem; }
</style>
