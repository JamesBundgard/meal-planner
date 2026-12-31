<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ask } from '../ask'
import { SAVED } from '../../domain/collection'
import ExportSheet from '../components/ExportSheet.vue'
import FoldedText from '../components/FoldedText.vue'
import IconButton from '../components/IconButton.vue'
import MenuItem from '../components/MenuItem.vue'
import MoreMenu from '../components/MoreMenu.vue'
import PlanSheet from '../components/PlanSheet.vue'
import RecipePicture from '../components/RecipePicture.vue'
import TopBar from '../components/TopBar.vue'
import { addDays, weekFrom } from '../../domain/dates'
import { titleOf } from '../../domain/meal'
import type { Recipe } from '../../domain/recipe'
import { listCollections } from '../../data/collections'
import { exportPlan } from '../../data/exportLibrary'
import { deletePlan, getPlan } from '../../data/plans'
import { listRecipes } from '../../data/recipes'
import { formatDay, formatWeekday } from '../formatDates'
import { returnTo } from '../navigation'
import { act } from '../useAction'
import { useLiveQuery } from '../useLiveQuery'
import { usePlans } from '../usePlans'

const props = defineProps<{ id: string }>()
const route = useRoute()
const router = useRouter()
const week = computed(() => weekFrom(route.query.week))
const { fillWeek } = usePlans()

const plan = useLiveQuery(() => getPlan(props.id), () => props.id)
const collections = useLiveQuery(listCollections)
const collection = computed(() => collections.value?.find(({ id }) => id === plan.value?.collectionId))
/** A week that waits for a plan has the list of all plans. */
const parent = computed(() => {
  if (route.query.week) return `/plans?week=${week.value}`
  return plan.value ? `/collections/${plan.value.collectionId}` : '/collections'
})
const open = ref<'edit' | 'export'>()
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

const remove = () => act(async () => {
  if (!(await ask(`Delete the plan “${plan.value!.name}”? Its recipes stay, and so do the weeks that you filled from it.`, 'Delete'))) return
  // Its collection is only known while it is there.
  const target = parent.value
  await deletePlan(props.id)
  returnTo(router, target)
})
</script>

<template>
  <TopBar :title="plan?.name" :parent="parent">
    <template v-if="plan" #tools>
      <IconButton icon="edit" :label="`Edit ${plan.name}`" @click="open = 'edit'" />
      <MoreMenu :label="`More for ${plan.name}`">
        <MenuItem icon="export" @click="open = 'export'">Export</MenuItem>
        <MenuItem icon="remove" @click="remove">Delete</MenuItem>
      </MoreMenu>
    </template>
  </TopBar>
  <template v-if="plan">
    <button type="button" @click="fillWeek(plan, week)">Use for the week of {{ formatDay(week, { month: 'short', day: 'numeric' }) }}</button>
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
    <FoldedText v-if="plan.overview" :key="id" :text="plan.overview" label="Whole introduction" />
    <PlanSheet v-if="open === 'edit'" :plan="plan" @close="open = undefined" />
    <ExportSheet v-if="open === 'export'" title="Export this plan" :make="() => exportPlan(id)" @close="open = undefined" />
  </template>
  <p v-else-if="plan === null" class="empty">This plan no longer exists.</p>
</template>
