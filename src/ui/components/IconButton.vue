<script setup lang="ts">
import { RouterLink, type RouteLocationRaw } from 'vue-router'
import type { IconName } from '../icons'
import AppIcon from './AppIcon.vue'

/** A button that is only an icon, or a link when it has `to`. `label` says what it does, and to what. */
defineProps<{ icon: IconName; label: string; to?: RouteLocationRaw }>()
</script>

<template>
  <RouterLink v-if="to" class="icon-button" :to="to" :aria-label="label" :title="label"><AppIcon :name="icon" /></RouterLink>
  <button v-else type="button" class="icon-button" :aria-label="label" :title="label"><AppIcon :name="icon" /></button>
</template>
