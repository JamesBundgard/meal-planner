<script setup lang="ts">
import { computed, useTemplateRef, watch, type Component } from 'vue'
import { useRoute } from 'vue-router'
import LayoutNotice from './components/LayoutNotice.vue'
import { notice } from './useAction'

/** Shows messages about the app itself, such as a new version. */
defineProps<{ status: Component }>()

const route = useRoute()
const tabs = [
  { to: '/week', label: 'Week', icon: 'M5 6h14v14H5zM5 10h14M9 3v4M15 3v4' },
  { to: '/recipes', label: 'Recipes', icon: 'M6 4h10a2 2 0 0 1 2 2v14H8a2 2 0 0 1-2-2zM6 17a2 2 0 0 1 2-2h10M10 8h4' },
  { to: '/shopping', label: 'Shopping', icon: 'M4 9h16l-2 11H6zM8 9l3-5M16 9l-3-5M9 14l2 2 4-4' },
]
/** Collections and plans belong to the tab that people came from. Only a week that is waiting for a plan goes along. */
const section = computed(() => (/^\/(collections|plans)\b/.test(route.path) ? (route.query.week ? '/week' : '/recipes') : route.path))

const toast = useTemplateRef('toast')
// As a popover it is also in front of an open sheet.
watch(toast, (element) => element?.showPopover?.())
// It belongs to what people did on the page that they were on.
watch(() => route.path, () => (notice.value = ''))
</script>

<template>
  <nav aria-label="Main">
    <RouterLink v-for="tab in tabs" :key="tab.to" :to="tab.to" :class="{ active: section.startsWith(tab.to) }">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path :d="tab.icon" /></svg>
      {{ tab.label }}
    </RouterLink>
  </nav>
  <main>
    <LayoutNotice />
    <RouterView />
  </main>
  <div v-if="notice" ref="toast" class="toast" role="alert" popover="manual">
    {{ notice }}
    <button @click="notice = ''">Close</button>
  </div>
  <component :is="status" />
</template>
