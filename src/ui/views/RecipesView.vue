<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRoute } from 'vue-router'
import CollectionSelect from '../components/CollectionSelect.vue'
import LibraryFiles from '../components/LibraryFiles.vue'
import RecipePicture from '../components/RecipePicture.vue'
import TagFilter from '../components/TagFilter.vue'
import { listRecipes } from '../../data/recipes'
import { findRecipes } from '../../domain/tags'
import { useLiveQuery } from '../useLiveQuery'

const recipes = useLiveQuery(listRecipes)
const search = ref('')
const tags = ref<string[]>([])
const { collection } = useRoute().query
const collectionId = ref(typeof collection === 'string' ? collection : '')
const matches = computed(() => recipes.value && findRecipes(recipes.value, search.value, tags.value, collectionId.value))
</script>

<template>
  <header class="bar">
    <h1>Recipes</h1>
    <RouterLink class="button" to="/recipes/new">New recipe</RouterLink>
  </header>
  <div v-if="recipes" class="links">
    <RouterLink class="back" to="/collections">Collections ›</RouterLink>
    <RouterLink class="back" to="/recipes/ingredients">Ingredients ›</RouterLink>
  </div>
  <template v-if="recipes?.length">
    <input v-model="search" class="field" type="search" aria-label="Search recipes" placeholder="Search by name" />
    <CollectionSelect v-model="collectionId" all class="below" />
    <TagFilter v-model="tags" :matches="matches ?? []" />
    <ul v-if="matches?.length">
      <li v-for="recipe in matches" :key="recipe.id">
        <RouterLink class="row" :to="`/recipes/${recipe.id}`">
          <RecipePicture class="thumb" :recipe-id="recipe.id" />
          <span>{{ recipe.name }}<small v-if="recipe.activeMinutes">{{ recipe.activeMinutes }} min active</small></span>
          <small v-if="recipe.rating !== undefined">{{ recipe.rating }}/10</small>
        </RouterLink>
      </li>
    </ul>
    <p v-else class="empty">No recipes match. Try another name, fewer tags or another collection.</p>
  </template>
  <p v-else-if="recipes" class="empty">No recipes yet. Add one you cook often, or import a file.</p>
  <LibraryFiles v-if="recipes" />
</template>
