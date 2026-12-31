<script setup lang="ts">
import { listCollections } from '../../data/collections'
import { useLiveQuery } from '../useLiveQuery'

/** Chooses a collection by its id. With `all`, no choice (an empty id) means every collection. */
defineProps<{ all?: boolean }>()
const chosen = defineModel<string>({ required: true })
const collections = useLiveQuery(listCollections)
</script>

<template>
  <!-- Nothing to choose when there is only "Saved". -->
  <select v-if="collections && (!all || collections.length > 1)" v-model="chosen" class="field" :aria-label="all ? 'Collection' : undefined">
    <option v-if="all" value="">All collections</option>
    <option v-for="{ id, name } in collections" :key="id" :value="id">{{ name }}</option>
  </select>
</template>
