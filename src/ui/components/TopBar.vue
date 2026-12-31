<script setup lang="ts">
import { useRouter } from 'vue-router'
import { goBack } from '../navigation'
import IconButton from './IconButton.vue'

/** The first line of every page. `parent` is where the arrow goes when people did not come from another page. */
defineProps<{ title?: string; parent?: string }>()
const router = useRouter()
</script>

<template>
  <header class="top">
    <IconButton v-if="parent" icon="back" label="Back" @click="goBack(router, parent)" />
    <h1 v-if="title">{{ title }}</h1>
    <slot />
    <div v-if="$slots.tools" class="tools"><slot name="tools" /></div>
  </header>
</template>
