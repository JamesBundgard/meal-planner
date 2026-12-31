<script setup lang="ts">
import { computed, ref } from 'vue'
import { listIngredients, listUnmatched } from '../../data/ingredients'
import { SECTIONS } from '../../domain/sections'
import TopBar from '../components/TopBar.vue'
import { useLiveQuery } from '../useLiveQuery'
import { count } from '../words'

const ingredients = useLiveQuery(listIngredients)
const unmatched = useLiveQuery(listUnmatched)
const search = ref('')
const matches = computed(() => {
  const term = search.value.trim().toLowerCase()
  return ingredients.value?.filter(({ name, aliases }) => [name, ...aliases].some((text) => text.toLowerCase().includes(term)))
})
const titles = new Map(SECTIONS.map(({ id, title }) => [id, title]))
</script>

<template>
  <TopBar title="Ingredients" parent="/recipes" />
  <template v-if="unmatched?.length">
    <h2>Lines without an ingredient</h2>
    <p class="empty">These go on the shopping list as typed. Edit the recipe to pick or add their ingredient.</p>
    <ul>
      <li v-for="({ text, recipe, recipeId }, index) in unmatched" :key="index">
        <RouterLink class="row" :to="`/recipes/${recipeId}/edit`"><span>{{ text }}<small>{{ recipe }}</small></span></RouterLink>
      </li>
    </ul>
    <h2>All ingredients</h2>
  </template>
  <template v-if="ingredients?.length">
    <input v-model="search" class="field" type="search" aria-label="Search ingredients" placeholder="Search by name" />
    <ul v-if="matches?.length">
      <li v-for="{ id, name, section, isStaple, recipes } in matches" :key="id">
        <RouterLink class="row" :to="`/recipes/ingredients/${id}`">
          <span>{{ name }}<small>{{ isStaple ? 'Staple' : titles.get(section) }}</small></span>
          <small>{{ count(recipes, 'recipe') }}</small>
        </RouterLink>
      </li>
    </ul>
    <p v-else class="empty">No ingredients match. Try another name.</p>
  </template>
  <p v-else-if="ingredients" class="empty">No ingredients yet. They come with the recipes that you add or import.</p>
</template>
