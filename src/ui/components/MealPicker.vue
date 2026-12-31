<script setup lang="ts">
import { computed, ref } from 'vue'
import type { Recipe } from '../../domain/recipe'
import { listRecipes } from '../../data/recipes'
import { findRecipes } from '../../domain/tags'
import { useLiveQuery } from '../useLiveQuery'
import AppSheet from './AppSheet.vue'
import CollectionSelect from './CollectionSelect.vue'
import RecipePicture from './RecipePicture.vue'
import TagFilter from './TagFilter.vue'

defineProps<{ title: string }>()
const emit = defineEmits<{ pick: [what: Recipe | string]; close: [] }>()

const recipes = useLiveQuery(listRecipes)
const text = ref('')
const tags = ref<string[]>([])
const collectionId = ref('')
const matches = computed(() => findRecipes(recipes.value ?? [], text.value, tags.value, collectionId.value))
</script>

<template>
  <AppSheet :title="title" @close="emit('close')">
    <input v-model="text" class="field" aria-label="Search recipes or type a meal" placeholder="Search recipes, or type a meal" autocomplete="off" />
    <button v-if="text.trim()" type="button" class="secondary add-text" @click="emit('pick', text)">Add “{{ text.trim() }}” without a recipe</button>
    <CollectionSelect v-model="collectionId" all class="below" />
    <TagFilter v-model="tags" :matches="matches" />
    <ul>
      <li v-for="recipe in matches" :key="recipe.id">
        <button type="button" class="row plain" @click="emit('pick', recipe)">
          <RecipePicture class="thumb" :recipe-id="recipe.id" />
          <span>{{ recipe.name }}</span>
          <small v-if="recipe.rating !== undefined">{{ recipe.rating }}/10</small>
        </button>
      </li>
    </ul>
  </AppSheet>
</template>
