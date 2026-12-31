<script setup lang="ts">
import { reactive } from 'vue'
import type { Recipe } from '../../domain/recipe'
import { useRecipeSearch, type RecipeSearch } from '../recipeSearch'
import AppSheet from './AppSheet.vue'
import HomeUses from './HomeUses.vue'
import IconButton from './IconButton.vue'
import RecipeFacts from './RecipeFacts.vue'
import RecipeFilters from './RecipeFilters.vue'
import RecipePicture from './RecipePicture.vue'

defineProps<{ title: string }>()
/** `roll` asks for a random recipe out of the ones that show. */
const emit = defineEmits<{ pick: [what: Recipe | string]; roll: [search: RecipeSearch]; close: [] }>()

const search = reactive<RecipeSearch>({ text: '', tags: [], collectionId: '', atHome: false })
const { matches } = useRecipeSearch(() => search)
</script>

<template>
  <AppSheet :title="title" @close="emit('close')">
    <template #tools><IconButton icon="random" label="Pick a random recipe" :disabled="!matches?.length" @click="emit('roll', { ...search })" /></template>
    <input v-model="search.text" class="field" aria-label="Search recipes or type a meal" placeholder="Search recipes, or type a meal" autocomplete="off" />
    <button v-if="search.text.trim()" type="button" class="secondary add-text" @click="emit('pick', search.text)">Add “{{ search.text.trim() }}” without a recipe</button>
    <RecipeFilters v-model:collection-id="search.collectionId" v-model:tags="search.tags" v-model:at-home="search.atHome" :matches="matches?.map(({ recipe }) => recipe) ?? []" />
    <p v-if="search.atHome && matches && !matches.length" class="empty">No recipe here uses what you have at home.</p>
    <ul>
      <li v-for="{ recipe, match } in matches" :key="recipe.id">
        <button type="button" class="row" @click="emit('pick', recipe)">
          <RecipePicture class="thumb" :recipe-id="recipe.id" />
          <span>{{ recipe.name }}<small class="facts"><RecipeFacts :recipe="recipe" :match="match" /></small><HomeUses v-if="match" :match="match" /></span>
        </button>
      </li>
    </ul>
  </AppSheet>
</template>
