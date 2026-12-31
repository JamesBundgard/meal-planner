<script setup lang="ts">
import AppIcon from './AppIcon.vue'

/** Opens and folds what comes below it. */
defineProps<{ count: number }>()
const open = defineModel<boolean>({ required: true })
</script>

<template>
  <button type="button" class="fold" :aria-expanded="open" @click="open = !open"><AppIcon name="next" /><span><slot /></span> <small>{{ count }}</small></button>
</template>

<style scoped>
.fold { flex: 1; display: flex; align-items: center; gap: 0.5rem; width: 100%; min-height: 3.25rem; padding: 0.5rem 0.25rem; border: 0; background: none; color: inherit; text-align: left; }
span { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.icon { width: 1.25rem; color: var(--accent); }
[aria-expanded='true'] .icon { transform: rotate(90deg); }
</style>
