<script lang="ts">
import { reactive } from 'vue'

/** Parts of collections that are folded, for as long as the app is open. */
const folded = reactive(new Set<string>())
</script>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { SAVED } from '../../domain/collection'
import CollectionSheet from '../components/CollectionSheet.vue'
import ExportButton from '../components/ExportButton.vue'
import RecipePicture from '../components/RecipePicture.vue'
import { titleOf, withNames } from '../../domain/meal'
import type { Plan } from '../../domain/plan'
import { listContents } from '../../data/collections'
import { exportCollection } from '../../data/exportLibrary'
import { useLiveQuery } from '../useLiveQuery'

const props = defineProps<{ id: string }>()
const route = useRoute()
const router = useRouter()
const query = computed(() => ({ week: route.query.week }))

const contents = useLiveQuery(listContents)
const content = computed(() => contents.value?.find(({ collection }) => collection.id === props.id))
/** Of all recipes, because a plan can use those of other collections. */
const names = computed(() => new Map(contents.value?.flatMap(({ recipes }) => recipes.map(({ id, name }) => [id, name]))))
/** The recipes to picture, each once. More than seven would be too narrow to see. */
const pictured = ({ meals }: Plan) => [...new Set(meals.flatMap((meal) => (meal.kind === 'recipe' ? meal.recipeId : [])))].slice(0, 7)
const editing = ref(false)

function fold(part: string, event: Event) {
  if ((event.target as HTMLDetailsElement).open) folded.delete(part)
  else folded.add(part)
}
</script>

<template>
  <RouterLink class="back" :to="{ path: '/collections', query }">‹ Collections</RouterLink>
  <template v-if="content">
    <h1>{{ content.collection.name }}</h1>
    <div v-if="id !== SAVED.id || content.plans.length || content.recipes.length" class="actions">
      <button v-if="id !== SAVED.id" type="button" class="secondary" @click="editing = true">Edit</button>
      <ExportButton v-if="content.plans.length || content.recipes.length" label="Export" :title="`Export “${content.collection.name}”`" :make="() => exportCollection(id)" />
    </div>
    <details :open="!folded.has(`${id} plans`)" @toggle="fold(`${id} plans`, $event)">
      <summary><h2>Plans</h2><small>{{ content.plans.length }}</small></summary>
      <ul v-if="content.plans.length" class="cards">
        <li v-for="plan in content.plans" :key="plan.id">
          <RouterLink class="card" :to="{ path: `/plans/${plan.id}`, query }">
            <span class="strip"><RecipePicture v-for="recipeId in pictured(plan)" :key="recipeId" :recipe-id="recipeId" /></span>
            <strong>{{ plan.name }}</strong>
            <small>{{ withNames(plan.meals, names).map(titleOf).join(' · ') }}</small>
          </RouterLink>
        </li>
      </ul>
      <p v-else class="empty">{{ id === SAVED.id ? 'No plans yet. Weeks that you save as a plan come here.' : 'No plans yet. Open a plan to move it here.' }}</p>
    </details>
    <details :open="!folded.has(`${id} recipes`)" @toggle="fold(`${id} recipes`, $event)">
      <summary><h2>Recipes</h2><small>{{ content.recipes.length }}</small></summary>
      <template v-if="content.recipes.length">
        <RouterLink class="back" :to="{ path: '/recipes', query: { collection: id } }">Search these recipes ›</RouterLink>
        <ul>
          <li v-for="recipe in content.recipes" :key="recipe.id">
            <RouterLink class="row" :to="`/recipes/${recipe.id}`">
              <RecipePicture class="thumb" :recipe-id="recipe.id" />
              <span>{{ recipe.name }}</span>
            </RouterLink>
          </li>
        </ul>
      </template>
      <p v-else class="empty">{{ id === SAVED.id ? 'No recipes yet. Recipes that you add come here.' : 'No recipes yet. Edit a recipe to move it here.' }}</p>
    </details>
    <CollectionSheet
      v-if="editing"
      :collection="content.collection"
      :is-empty="!content.plans.length && !content.recipes.length"
      @deleted="router.replace({ path: '/collections', query })"
      @close="editing = false"
    />
  </template>
  <p v-else-if="contents" class="empty">This collection no longer exists.</p>
</template>

<style scoped>
.actions { margin: 0 0 1.25rem; }
details { border-top: 1px solid var(--line); }
summary { display: flex; align-items: center; gap: 0.75rem; min-height: 3.5rem; padding: 0.5rem 0.25rem; cursor: pointer; list-style: none; }
summary::-webkit-details-marker { display: none; }
summary::before { content: '›'; flex: none; width: 1rem; color: var(--accent); font-size: 1.5rem; line-height: 1; text-align: center; }
details[open] > summary::before { transform: rotate(90deg); }
summary h2 { flex: 1; margin: 0; }
.cards { margin: 0.25rem 0 1.5rem; }
.card { overflow-wrap: anywhere; }
</style>
