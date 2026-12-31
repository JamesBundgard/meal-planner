<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ask } from '../ask'
import ExportSheet from '../components/ExportSheet.vue'
import IconButton from '../components/IconButton.vue'
import MenuItem from '../components/MenuItem.vue'
import MoreMenu from '../components/MoreMenu.vue'
import RecipeFacts from '../components/RecipeFacts.vue'
import RecipePicture from '../components/RecipePicture.vue'
import ServingsStepper from '../components/ServingsStepper.vue'
import TopBar from '../components/TopBar.vue'
import WeekSheet from '../components/WeekSheet.vue'
import { listCollections } from '../../data/collections'
import { exportRecipe } from '../../data/exportLibrary'
import { deleteRecipe, getRecipe } from '../../data/recipes'
import { NUTRIENTS } from '../../domain/nutrition'
import { scaleIngredient } from '../../domain/scaleLine'
import { returnTo } from '../navigation'
import { act } from '../useAction'
import { useLiveQuery } from '../useLiveQuery'

const props = defineProps<{ id: string }>()
const route = useRoute()
const router = useRouter()

const recipe = useLiveQuery(() => getRecipe(props.id), () => props.id)
const collections = useLiveQuery(listCollections)
const collection = computed(() => collections.value?.find(({ id }) => id === recipe.value?.collectionId))
const chosenServings = ref<number>()
/** A meal of the week opens the recipe for its own servings. */
watch(() => [props.id, route.query.servings], ([, value]) => {
  const fromMeal = Number(value)
  chosenServings.value = Number.isInteger(fromMeal) && fromMeal > 0 && fromMeal < 100 ? fromMeal : undefined
}, { immediate: true })
const servings = computed({
  get: () => chosenServings.value ?? recipe.value?.servings ?? 1,
  set: (value) => (chosenServings.value = value),
})
const servingsLabel = computed(() => {
  const { makes, servings: base, servingsMax } = recipe.value!
  if (makes) return `${servings.value} ${servings.value === 1 ? 'batch' : 'batches'}`
  return `Serves ${servings.value}${servingsMax && servings.value === base ? `–${servingsMax}` : ''}`
})
const ingredients = computed(() => {
  const current = recipe.value
  const factor = servings.value / (current?.servings ?? 1)
  return current?.ingredients.map(({ text, substitutions }) => ({
    text: scaleIngredient(text, factor),
    swaps: substitutions.map((swap) => scaleIngredient(swap.text, factor) + (swap.note ? ` (${swap.note})` : '')),
  }))
})
/** Per serving, so it stays the same for other servings. Only what is known. */
const nutrition = computed(() =>
  NUTRIENTS.flatMap(({ id, label, unit }) => {
    const value = recipe.value?.nutrition?.[id]
    return value === undefined ? [] : [{ label, value: `${value.toLocaleString()} ${unit}` }]
  }),
)

const open = ref<'week' | 'export'>()
const remove = () => act(async () => {
  if (!recipe.value || !(await ask(`Delete “${recipe.value.name}”?`, 'Delete'))) return
  await deleteRecipe(props.id)
  returnTo(router, '/recipes')
})
</script>

<template>
  <TopBar parent="/recipes">
    <template v-if="recipe" #tools>
      <IconButton icon="plan" :label="`Add ${recipe.name} to a week`" @click="open = 'week'" />
      <IconButton icon="edit" :label="`Edit ${recipe.name}`" :to="`/recipes/${id}/edit`" />
      <MoreMenu :label="`More for ${recipe.name}`">
        <MenuItem icon="export" @click="open = 'export'">Export</MenuItem>
        <MenuItem icon="remove" @click="remove">Delete</MenuItem>
      </MoreMenu>
    </template>
  </TopBar>
  <template v-if="recipe">
    <RecipePicture class="picture" :recipe-id="id" />
    <h1>{{ recipe.name }}</h1>
    <div class="facts">
      <RecipeFacts :recipe="recipe" :servings="servings" />
      <span v-if="recipe.makes">{{ recipe.makes }}</span>
      <ul v-if="recipe.tags.length" class="tags" aria-label="Tags">
        <li v-for="tag in recipe.tags" :key="tag">{{ tag }}</li>
      </ul>
      <RouterLink v-if="collection" :to="`/collections/${collection.id}`">{{ collection.name }}</RouterLink>
    </div>
    <p v-if="recipe.description" class="notes">{{ recipe.description }}</p>

    <div class="line-of">
      <h2>{{ ingredients?.length ? 'Ingredients' : recipe.makes ? 'Batches' : 'Servings' }}</h2>
      <ServingsStepper v-model="servings" :label="servingsLabel" />
    </div>
    <ul v-if="ingredients?.length" class="ingredients">
      <li v-for="({ text, swaps }, index) in ingredients" :key="index" class="line">
        {{ text }}
        <small v-if="swaps.length" class="swaps">or {{ swaps.join(', or ') }}</small>
      </li>
    </ul>
    <template v-if="recipe.steps.length">
      <h2>Instructions</h2>
      <p v-if="servings !== recipe.servings" class="empty">Amounts in the instructions are for {{ recipe.makes ? 'one batch' : `${recipe.servings} servings` }}.</p>
      <ol>
        <li v-for="(step, index) in recipe.steps" :key="index">{{ step }}</li>
      </ol>
    </template>
    <template v-if="recipe.ratingNote || recipe.notes">
      <h2>Notes</h2>
      <!-- What people thought of it when they made it, so it helps most the next time. -->
      <p v-if="recipe.ratingNote" class="notes">{{ recipe.ratingNote }}</p>
      <p v-if="recipe.notes" class="notes">{{ recipe.notes }}</p>
    </template>
    <template v-if="nutrition.length">
      <h2>Nutrition per serving</h2>
      <dl class="nutrition">
        <div v-for="{ label, value } in nutrition" :key="label"><dt>{{ label }}</dt><dd>{{ value }}</dd></div>
      </dl>
    </template>
    <p v-if="recipe.link"><a :href="recipe.link" target="_blank" rel="noopener noreferrer">Open original recipe</a></p>

    <WeekSheet v-if="open === 'week'" :recipe="recipe" :servings="servings" @close="open = undefined" />
    <ExportSheet v-if="open === 'export'" title="Export this recipe" :make="() => exportRecipe(id)" @close="open = undefined" />
  </template>
  <p v-else-if="recipe === null" class="empty">This recipe no longer exists.</p>
</template>

<style scoped>
h1 { margin: 0.75rem 0 0.5rem; }
.line-of { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0 0.5rem; margin-top: 1rem; }
.line-of h2 { margin: 0; }
.ingredients { margin-top: 0.25rem; }
</style>
