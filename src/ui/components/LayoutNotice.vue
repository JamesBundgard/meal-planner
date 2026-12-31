<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { hasContent } from '../../data/exportLibrary'
import { hasOldData } from '../../data/oldData'
import { useLiveQuery } from '../useLiveQuery'

/** TEMPORARY, like domain/version2.ts: for the time in which data of the previous version may still have to come over. */
const filled = useLiveQuery(hasContent)
const old = ref(false)
onMounted(async () => (old.value = await hasOldData()))
</script>

<template>
  <aside v-if="old && filled === false" role="status">
    <strong>Import your export to get your data back here</strong>
    <p>
      This version stores data in a new way, so it starts empty. Your old data was not deleted. Open <RouterLink to="/recipes">Recipes</RouterLink>, choose
      “Import files” or “Google Drive”, and pick the file that you exported from the previous version.
    </p>
  </aside>
</template>

<style scoped>
aside { margin-bottom: 1.5rem; padding: 0.875rem 1rem; border: 1px solid var(--accent); border-radius: 0.625rem; background: var(--surface); }
p { margin: 0.375rem 0 0; }
</style>
