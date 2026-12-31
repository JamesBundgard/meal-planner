<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ask } from '../ask'
import { SAVED } from '../../domain/collection'
import ExportButton from '../components/ExportButton.vue'
import PlanMove from '../components/PlanMove.vue'
import PlanSheet from '../components/PlanSheet.vue'
import RecipePicture from '../components/RecipePicture.vue'
import { addDays, weekFrom } from '../../domain/dates'
import { titleOf } from '../../domain/meal'
import type { Recipe } from '../../domain/recipe'
import { listCollections } from '../../data/collections'
import { exportPlan } from '../../data/exportLibrary'
import { applyPlan, getPlan, mealsReplacedBy } from '../../data/plans'
import { listRecipes } from '../../data/recipes'
import { formatDay, formatWeekday } from '../formatDates'
import { useAction } from '../useAction'
import { useLiveQuery } from '../useLiveQuery'

const props = defineProps<{ id: string }>()
const route = useRoute()
const router = useRouter()
const week = computed(() => weekFrom(route.query.week))

const plan = useLiveQuery(() => getPlan(props.id), () => props.id)
const collections = useLiveQuery(listCollections)
const collection = computed(() => collections.value?.find(({ id }) => id === plan.value?.collectionId))
/** Where people came from: the plan's collection. */
const back = computed(() => ({ path: collection.value ? `/collections/${collection.value.id}` : '/collections', query: { week: route.query.week } }))
const editing = ref(false)
/** Names the collection of a recipe that comes from another one than the plan. Plans in "Saved" mix them anyway. */
function sourceOf(recipe: Recipe) {
  const source = collections.value?.find(({ id }) => id === recipe.collectionId)
  return source && collection.value && ![source.id, SAVED.id].includes(collection.value.id) ? `, from ${source.name}` : ''
}
const recipes = useLiveQuery(listRecipes)
const meals = computed(() => {
  const byId = new Map(recipes.value?.map((recipe) => [recipe.id, recipe]))
  return recipes.value && plan.value?.meals.map((meal) => ({ meal, recipe: meal.kind === 'recipe' ? byId.get(meal.recipeId) : undefined, when: `${formatWeekday(addDays(week.value, meal.day))} ${meal.slot}` }))
})
const { error, run } = useAction()

async function use() {
  if (!plan.value) return
  const replaced = await mealsReplacedBy(plan.value, week.value)
  const names = replaced.map(titleOf).join(', ')
  if (replaced.length && !(await ask(`Replace these meals of the week? ${names}`, 'Replace'))) return
  await applyPlan(plan.value, week.value)
  router.push({ path: '/week', query: { week: week.value } })
}
</script>

<template>
  <RouterLink class="back" :to="back">‹ {{ collection?.name ?? 'Collections' }}</RouterLink>
  <template v-if="plan">
    <h1>{{ plan.name }}</h1>
    <div class="actions">
      <button @click="run(use)">Use for the week of {{ formatDay(week, { month: 'short', day: 'numeric' }) }}</button>
      <button type="button" class="secondary" @click="editing = true">Edit</button>
      <ExportButton label="Export" title="Export this plan" :make="() => exportPlan(id)" />
    </div>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <PlanMove v-if="collection" :plan-id="id" :current="collection" />
    <p class="notes">{{ plan.overview }}</p>
    <ul>
      <li v-for="({ meal, recipe, when }, index) in meals" :key="index">
        <RouterLink v-if="recipe && meal.kind === 'recipe'" class="row" :to="`/recipes/${recipe.id}`">
          <RecipePicture class="thumb" :recipe-id="recipe.id" />
          <span><small>{{ when }}<template v-if="meal.servings">, serves {{ meal.servings }}</template>{{ sourceOf(recipe) }}</small>{{ recipe.name }}</span>
        </RouterLink>
        <p v-else class="row">
          <span><small>{{ when }}<template v-if="meal.kind === 'recipe'">, deleted recipe, will be left out</template></small>{{ titleOf(meal) }}</span>
        </p>
      </li>
    </ul>
    <PlanSheet v-if="editing" :plan="plan" @deleted="router.replace(back)" @close="editing = false" />
  </template>
  <p v-else-if="plan === null" class="empty">This plan no longer exists.</p>
</template>
