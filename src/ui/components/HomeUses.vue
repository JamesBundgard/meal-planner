<script setup lang="ts">
import type { HomeMatch } from '../../domain/home'

/** Which food at home a recipe can use. */
defineProps<{ match: HomeMatch }>()
</script>

<template>
  <small class="uses">
    <span class="spoken">Uses </span>
    <template v-for="({ id, name, insteadOf, isExpired }, index) in match.used" :key="id">
      {{ index ? ', ' : '' }}<span :class="{ error: isExpired }">{{ name }}<span v-if="isExpired" class="spoken"> (expired)</span></span><template v-if="insteadOf"> instead of {{ insteadOf }}</template>
    </template>
  </small>
</template>

<style scoped>
/* Two lines at most, so that the list stays short. */
.uses { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2; overflow: hidden; }
</style>
