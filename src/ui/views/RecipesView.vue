<script setup lang="ts">
import { reactive, useTemplateRef, watch } from 'vue'
import { useRoute, useRouter, type LocationQuery } from 'vue-router'
import HomeUses from '../components/HomeUses.vue'
import IconButton from '../components/IconButton.vue'
import LibraryFiles from '../components/LibraryFiles.vue'
import MenuItem from '../components/MenuItem.vue'
import MoreMenu from '../components/MoreMenu.vue'
import RecipeFacts from '../components/RecipeFacts.vue'
import RecipeFilters from '../components/RecipeFilters.vue'
import RecipePicture from '../components/RecipePicture.vue'
import TopBar from '../components/TopBar.vue'
import { useRecipeSearch } from '../recipeSearch'

const files = useTemplateRef('files')
const route = useRoute()
const router = useRouter()

/** The filters are in the address, so that going back and loading the page again keep them. */
const read = ({ search, tag, collection, home }: LocationQuery) => ({
  text: String(search ?? ''),
  tags: [tag].flat().filter((name) => typeof name === 'string'),
  collectionId: String(collection ?? ''),
  atHome: home !== undefined,
})
const filters = reactive(read(route.query))
watch(filters, ({ text, tags, collectionId, atHome }) =>
  router.replace({ query: { search: text || undefined, tag: tags.length ? tags : undefined, collection: collectionId || undefined, home: atHome ? '1' : undefined } }))
// The tab opens the whole list again. The next page has a query of its own.
watch(() => route.query, (query) => route.path === '/recipes' && Object.assign(filters, read(query)))
const { recipes, matches } = useRecipeSearch(() => filters)
</script>

<template>
  <TopBar>
    <h1 :class="{ spoken: recipes?.length }">Recipes</h1>
    <input v-if="recipes?.length" v-model="filters.text" class="field" type="search" aria-label="Search recipes" placeholder="Search recipes" />
    <template #tools>
      <IconButton icon="add" label="New recipe" to="/recipes/new" />
      <MoreMenu label="More for recipes">
        <MenuItem icon="collections" to="/collections">Collections</MenuItem>
        <MenuItem icon="ingredients" to="/recipes/ingredients">Ingredients</MenuItem>
        <MenuItem v-for="{ icon, label, run } in files?.actions" :key="label" :icon="icon" @click="run">{{ label }}</MenuItem>
      </MoreMenu>
    </template>
  </TopBar>
  <RecipeFilters v-if="recipes?.length" v-model:collection-id="filters.collectionId" v-model:tags="filters.tags" v-model:at-home="filters.atHome" :matches="matches?.map(({ recipe }) => recipe) ?? []" />
  <LibraryFiles ref="files" />
  <template v-if="recipes?.length">
    <ul v-if="matches?.length">
      <li v-for="{ recipe, match } in matches" :key="recipe.id">
        <RouterLink class="row" :to="`/recipes/${recipe.id}`">
          <RecipePicture class="thumb" :recipe-id="recipe.id" />
          <span>{{ recipe.name }}<small class="facts"><RecipeFacts :recipe="recipe" :match="match" /></small><HomeUses v-if="match" :match="match" /></span>
        </RouterLink>
      </li>
    </ul>
    <p v-else-if="matches && filters.atHome" class="empty">No recipe here uses what you have at home.</p>
    <p v-else-if="matches" class="empty">No recipes match. Try another name, fewer tags or another collection.</p>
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
