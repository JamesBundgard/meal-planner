<script setup lang="ts">
import { computed, useTemplateRef, watch, type Component } from 'vue'
import { useRoute } from 'vue-router'
import AppIcon from './components/AppIcon.vue'
import LayoutNotice from './components/LayoutNotice.vue'
import { message } from './message'
import { notice } from './useAction'

/** Shows messages about the app itself, such as a new version. */
defineProps<{ status: Component }>()

const route = useRoute()
const tabs = [
  { to: '/week', label: 'Week', icon: 'week' },
  { to: '/recipes', label: 'Recipes', icon: 'recipes' },
  { to: '/shopping', label: 'Shopping', icon: 'shopping' },
] as const
/** Plans belong to the week that waits for one, or else to their collection. */
const section = computed(() => (/^\/(collections|plans)\b/.test(route.path) ? (route.query.week || route.path === '/plans' ? '/week' : '/recipes') : route.path))

const toast = useTemplateRef('toast')
// As a popover it is also in front of an open sheet.
watch(toast, (element) => element?.showPopover?.())
// It belongs to what people did on the page that they were on.
watch(() => route.path, () => (notice.value = ''))
</script>

<template>
  <nav aria-label="Main">
    <RouterLink v-for="tab in tabs" :key="tab.to" :to="tab.to" :class="{ active: section.startsWith(tab.to) }">
      <AppIcon :name="tab.icon" />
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
  <!-- Always there, so that screen readers notice what comes into it. -->
  <div role="status"><p v-if="message" class="toast done">{{ message }}</p></div>
  <component :is="status" />
</template>
