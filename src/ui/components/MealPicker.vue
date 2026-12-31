<script setup lang="ts">
import { computed, ref } from 'vue'
import type { Recipe } from '../../domain/recipe'
import { listRecipes } from '../../data/recipes'
import { findRecipes } from '../../domain/tags'
import type { RecipeSearch } from '../randomMeal'
import { useLiveQuery } from '../useLiveQuery'
import AppSheet from './AppSheet.vue'
import IconButton from './IconButton.vue'
import RecipeFacts from './RecipeFacts.vue'
import RecipeFilters from './RecipeFilters.vue'
import RecipePicture from './RecipePicture.vue'

defineProps<{ title: string }>()
/** `roll` asks for a random recipe out of the ones that show. */
const emit = defineEmits<{ pick: [what: Recipe | string]; roll: [search: RecipeSearch]; close: [] }>()

const recipes = useLiveQuery(listRecipes)
const text = ref('')
const tags = ref<string[]>([])
const collectionId = ref('')
const matches = computed(() => findRecipes(recipes.value ?? [], text.value, tags.value, collectionId.value))
</script>

<template>
  <AppSheet :title="title" @close="emit('close')">
    <template #tools><IconButton icon="random" label="Pick a random recipe" :disabled="!matches.length" @click="emit('roll', { text, tags, collectionId })" /></template>
    <input v-model="text" class="field" aria-label="Search recipes or type a meal" placeholder="Search recipes, or type a meal" autocomplete="off" />
    <button v-if="text.trim()" type="button" class="secondary add-text" @click="emit('pick', text)">Add “{{ text.trim() }}” without a recipe</button>
    <RecipeFilters v-model:collection-id="collectionId" v-model:tags="tags" :matches="matches" />
    <ul>
      <li v-for="recipe in matches" :key="recipe.id">
        <button type="button" class="row" @click="emit('pick', recipe)">
          <RecipePicture class="thumb" :recipe-id="recipe.id" />
          <span>{{ recipe.name }}<small class="facts"><RecipeFacts :recipe="recipe" /></small></span>
        </button>
      </li>
    </ul>
  </AppSheet>
</template>
