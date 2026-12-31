<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { hasContent } from '../../data/exportLibrary'
import { hasOldData } from '../../data/oldData'
import { useLiveQuery } from '../useLiveQuery'

/** For an app without anything in it. LayoutNotice says more to people with data of the previous version. */
const filled = useLiveQuery(hasContent)
const isNew = ref(false)
onMounted(async () => (isNew.value = !(await hasOldData())))
</script>

<template>
  <aside v-if="isNew && filled === false">
    <strong>Start with your recipes</strong>
    <p>
      Everything you add stays in this browser, on this device. If you have an export from another device, bring it over from a file or from Google Drive.
      Otherwise add your first recipe, or type a meal for a day below.
    </p>
    <div class="actions">
      <RouterLink class="button" to="/recipes">Import recipes</RouterLink>
      <RouterLink class="button secondary" to="/recipes/new">New recipe</RouterLink>
    </div>
  </aside>
</template>

<style scoped>
aside { margin-bottom: 1.5rem; padding: 0.875rem 1rem; border: 1px solid var(--accent); border-radius: 0.625rem; background: var(--surface); }
p { margin: 0.375rem 0 0; }
.actions { flex-wrap: wrap; margin-top: 0.875rem; }
</style>
