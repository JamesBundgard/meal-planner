<script setup lang="ts">
import { computed, reactive, watch } from 'vue'
import { useRoute, useRouter, type LocationQuery } from 'vue-router'
import CollectionSelect from '../components/CollectionSelect.vue'
import LibraryFiles from '../components/LibraryFiles.vue'
import RecipePicture from '../components/RecipePicture.vue'
import TagFilter from '../components/TagFilter.vue'
import { listRecipes } from '../../data/recipes'
import { findRecipes } from '../../domain/tags'
import { useLiveQuery } from '../useLiveQuery'

const recipes = useLiveQuery(listRecipes)
const route = useRoute()
const router = useRouter()

/** The filters are in the address, so that going back and loading the page again keep them. */
const read = ({ search, tag, collection }: LocationQuery) => ({
  search: String(search ?? ''),
  tags: [tag].flat().filter((name) => typeof name === 'string'),
  collectionId: String(collection ?? ''),
})
const filters = reactive(read(route.query))
watch(filters, ({ search, tags, collectionId }) =>
  router.replace({ query: { search: search || undefined, tag: tags.length ? tags : undefined, collection: collectionId || undefined } }))
// The tab opens the whole list again. The next page has a query of its own.
watch(() => route.query, (query) => route.path === '/recipes' && Object.assign(filters, read(query)))
const matches = computed(() => recipes.value && findRecipes(recipes.value, filters.search, filters.tags, filters.collectionId))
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
    <input v-model="filters.search" class="field" type="search" aria-label="Search recipes" placeholder="Search by name" />
    <CollectionSelect v-model="filters.collectionId" all class="below" />
    <TagFilter v-model="filters.tags" :matches="matches ?? []" />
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
