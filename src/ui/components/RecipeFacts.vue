<script setup lang="ts">
import { computed } from 'vue'
import { totalCalories } from '../../domain/nutrition'
import type { Recipe } from '../../domain/recipe'
import { count } from '../words'
import AppIcon from './AppIcon.vue'

/** The calories are for all of these servings together, or else for as many as the recipe is for. */
const props = defineProps<{ recipe: Pick<Recipe, 'activeMinutes' | 'rating' | 'servings' | 'nutrition' | 'makes'>; servings?: number }>()
const total = computed(() => props.servings ?? props.recipe.servings)
const calories = computed(() => totalCalories(props.recipe, total.value))
</script>

<template>
  <span v-if="recipe.activeMinutes" class="fact"><AppIcon name="time" />{{ recipe.activeMinutes }} min<span class="spoken"> active</span></span>
  <span v-if="recipe.rating !== undefined" class="fact"><AppIcon name="rating" /><span class="spoken">, rated </span>{{ recipe.rating }}<span class="spoken"> of 10</span></span>
  <span v-if="calories !== undefined" class="fact"><span class="spoken">, </span>{{ calories.toLocaleString() }} cal<span class="spoken"> in total for {{ count(total, 'serving') }}</span></span>
</template>
