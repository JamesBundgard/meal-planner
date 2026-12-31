<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRoute } from 'vue-router'
import CollectionSheet from '../components/CollectionSheet.vue'
import LibraryFiles from '../components/LibraryFiles.vue'
import { listContents } from '../../data/collections'
import { useLiveQuery } from '../useLiveQuery'
import { count } from '../words'

const route = useRoute()
/** Set when a week is waiting for a plan. */
const week = computed(() => route.query.week)
const contents = useLiveQuery(listContents)
const adding = ref(false)
</script>

<template>
  <RouterLink class="back" :to="week ? { path: '/week', query: { week } } : '/recipes'">‹ {{ week ? 'Week' : 'Recipes' }}</RouterLink>
  <header class="bar">
    <h1>Collections</h1>
    <button type="button" @click="adding = true">New collection</button>
  </header>
  <p v-if="week">Open a collection to choose a plan for the week.</p>
  <ul>
    <li v-for="{ collection, plans, recipes } in contents" :key="collection.id">
      <RouterLink class="row" :to="{ path: `/collections/${collection.id}`, query: { week } }">
        <span>{{ collection.name }}<small>{{ count(plans.length, 'plan') }}, {{ count(recipes.length, 'recipe') }}</small></span>
        <small aria-hidden="true">›</small>
      </RouterLink>
    </li>
  </ul>
  <LibraryFiles />
  <CollectionSheet v-if="adding" @close="adding = false" />
</template>
