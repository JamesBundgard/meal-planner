<script setup lang="ts">
import { RouterLink, type RouteLocationRaw } from 'vue-router'
import type { IconName } from '../icons'
import AppIcon from './AppIcon.vue'

defineProps<{ icon: IconName; to?: RouteLocationRaw }>()
</script>

<template>
  <RouterLink v-if="to" class="menu-item" :to="to"><AppIcon :name="icon" /><slot /></RouterLink>
  <button v-else type="button" class="menu-item"><AppIcon :name="icon" /><slot /></button>
</template>

<style scoped>
.menu-item { display: flex; align-items: center; gap: 0.75rem; width: 100%; min-height: 2.75rem; padding: 0 0.75rem; border: 0; border-radius: 0.5rem; background: none; color: inherit; font-weight: 400; text-align: left; text-decoration: none; }
.menu-item:hover { background: var(--bg); }
.icon { width: 1.25rem; color: var(--accent); }
</style>
