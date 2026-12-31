<script setup lang="ts">
import { ICONS, type IconName } from '../icons'

/** Only a picture. Whoever uses it says in words what it means. */
defineProps<{ name: IconName }>()
</script>

<template>
  <!-- eslint-disable-next-line vue/no-v-html -- The shapes are our own. -->
  <svg class="icon" viewBox="0 0 24 24" aria-hidden="true" v-html="ICONS[name]" />
</template>
