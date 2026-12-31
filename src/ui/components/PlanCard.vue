<script setup lang="ts">
import { computed } from 'vue'
import type { RouteLocationRaw } from 'vue-router'
import { titleOf, withNames } from '../../domain/meal'
import type { Plan } from '../../domain/plan'
import RecipePicture from './RecipePicture.vue'

/** `names` are those of all recipes, because a plan can use recipes of other collections. The slot is for a button. */
const props = defineProps<{ plan: Plan; names: ReadonlyMap<string, string>; to: RouteLocationRaw }>()
/** The recipes to picture, each once. More than seven would be too narrow to see. */
const pictured = computed(() => [...new Set(props.plan.meals.flatMap((meal) => (meal.kind === 'recipe' ? meal.recipeId : [])))].slice(0, 7))
</script>

<template>
  <div class="card">
    <RouterLink :to="to">
      <span class="strip"><RecipePicture v-for="recipeId in pictured" :key="recipeId" :recipe-id="recipeId" /></span>
      <strong>{{ plan.name }}</strong>
      <small>{{ withNames(plan.meals, names).map(titleOf).join(' · ') }}</small>
    </RouterLink>
    <slot />
  </div>
</template>

<style scoped>
.card { display: flex; flex-direction: column; gap: 0.75rem; height: 100%; padding: 0.75rem; border: 1px solid var(--line); border-radius: 0.75rem; background: var(--surface); overflow-wrap: anywhere; }
a { flex: 1; display: flex; flex-direction: column; gap: 0.25rem; color: inherit; text-decoration: none; }
</style>
