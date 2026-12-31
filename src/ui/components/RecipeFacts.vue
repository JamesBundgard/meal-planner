<script setup lang="ts">
import { totalCalories } from '../../domain/nutrition'
import type { Recipe } from '../../domain/recipe'
import { count } from '../words'
import AppIcon from './AppIcon.vue'

/** `calories` adds those of all servings that the recipe is for. */
defineProps<{ recipe: Pick<Recipe, 'activeMinutes' | 'rating' | 'servings' | 'nutrition' | 'makes'>; calories?: boolean }>()
</script>

<template>
  <span v-if="recipe.activeMinutes" class="fact"><AppIcon name="time" />{{ recipe.activeMinutes }} min<span class="spoken"> active</span></span>
  <span v-if="recipe.rating !== undefined" class="fact"><AppIcon name="rating" /><span class="spoken">, rated </span>{{ recipe.rating }}<span class="spoken"> of 10</span></span>
  <span v-if="calories && totalCalories(recipe, recipe.servings) !== undefined" class="fact">
    <span class="spoken">, </span>{{ totalCalories(recipe, recipe.servings)!.toLocaleString() }} cal<span class="spoken"> in total for {{ count(recipe.servings, 'serving') }}</span>
  </span>
</template>
