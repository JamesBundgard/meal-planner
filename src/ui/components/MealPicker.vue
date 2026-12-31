<script setup lang="ts">
import { computed, ref } from 'vue'
import type { Recipe } from '../../domain/recipe'
import { listRecipes } from '../../data/recipes'
import { pickRandom } from '../../domain/random'
import { findRecipes } from '../../domain/tags'
import { useLiveQuery } from '../useLiveQuery'
import AppSheet from './AppSheet.vue'
import IconButton from './IconButton.vue'
import RecipeFacts from './RecipeFacts.vue'
import RecipeFilters from './RecipeFilters.vue'
import RecipePicture from './RecipePicture.vue'

defineProps<{ title: string }>()
/** `atRandom` is for a recipe that people did not choose themselves. */
const emit = defineEmits<{ pick: [what: Recipe | string, atRandom?: boolean]; close: [] }>()

const recipes = useLiveQuery(listRecipes)
const text = ref('')
const tags = ref<string[]>([])
const collectionId = ref('')
const matches = computed(() => findRecipes(recipes.value ?? [], text.value, tags.value, collectionId.value))

function roll() {
  const recipe = pickRandom(matches.value)
  if (recipe) emit('pick', recipe, true)
}
</script>

<template>
  <AppSheet :title="title" @close="emit('close')">
    <template #tools><IconButton icon="random" label="Pick a random recipe" :disabled="!matches.length" @click="roll" /></template>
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
