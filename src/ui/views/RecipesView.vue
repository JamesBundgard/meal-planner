<script setup lang="ts">
import { computed, reactive, useTemplateRef, watch } from 'vue'
import { useRoute, useRouter, type LocationQuery } from 'vue-router'
import IconButton from '../components/IconButton.vue'
import LibraryFiles from '../components/LibraryFiles.vue'
import MenuItem from '../components/MenuItem.vue'
import MoreMenu from '../components/MoreMenu.vue'
import RecipeFacts from '../components/RecipeFacts.vue'
import RecipeFilters from '../components/RecipeFilters.vue'
import RecipePicture from '../components/RecipePicture.vue'
import TopBar from '../components/TopBar.vue'
import { listRecipes } from '../../data/recipes'
import { findRecipes } from '../../domain/tags'
import { useLiveQuery } from '../useLiveQuery'

const recipes = useLiveQuery(listRecipes)
const files = useTemplateRef('files')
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
  <TopBar>
    <h1 :class="{ spoken: recipes?.length }">Recipes</h1>
    <input v-if="recipes?.length" v-model="filters.search" class="field" type="search" aria-label="Search recipes" placeholder="Search recipes" />
    <template #tools>
      <IconButton icon="add" label="New recipe" to="/recipes/new" />
      <MoreMenu label="More for recipes">
        <MenuItem icon="collections" to="/collections">Collections</MenuItem>
        <MenuItem icon="ingredients" to="/recipes/ingredients">Ingredients</MenuItem>
        <MenuItem v-for="{ icon, label, run } in files?.actions" :key="label" :icon="icon" @click="run">{{ label }}</MenuItem>
      </MoreMenu>
    </template>
  </TopBar>
  <RecipeFilters v-if="recipes?.length" v-model:collection-id="filters.collectionId" v-model:tags="filters.tags" :matches="matches ?? []" />
  <LibraryFiles ref="files" />
  <template v-if="recipes?.length">
    <ul v-if="matches?.length">
      <li v-for="recipe in matches" :key="recipe.id">
        <RouterLink class="row" :to="`/recipes/${recipe.id}`">
          <RecipePicture class="thumb" :recipe-id="recipe.id" />
          <span>{{ recipe.name }}<small class="facts"><RecipeFacts :recipe="recipe" calories /></small></span>
        </RouterLink>
      </li>
    </ul>
    <p v-else class="empty">No recipes match. Try another name, fewer tags or another collection.</p>
  </template>
  <template v-else-if="recipes">
    <p class="empty">No recipes yet. Add one you cook often, or import a file.</p>
    <div class="actions begin">
      <button v-for="{ label, run } in files?.actions" :key="label" type="button" class="secondary" @click="run">{{ label }}</button>
      <RouterLink class="button secondary" to="/recipes/new">New recipe</RouterLink>
    </div>
  </template>
</template>

<style scoped>
.begin { flex-wrap: wrap; margin-top: 1rem; }
</style>
