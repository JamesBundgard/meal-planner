<script setup lang="ts">
import type { Recipe } from '../../domain/recipe'
import AppIcon from './AppIcon.vue'

defineProps<{ recipe: Pick<Recipe, 'activeMinutes' | 'rating'> }>()
</script>

<template>
  <span v-if="recipe.activeMinutes" class="fact"><AppIcon name="time" />{{ recipe.activeMinutes }} min<span class="spoken"> active</span></span>
  <span v-if="recipe.rating !== undefined" class="fact"><AppIcon name="rating" /><span class="spoken">Rated </span>{{ recipe.rating }}<span class="spoken"> of 10</span></span>
</template>
