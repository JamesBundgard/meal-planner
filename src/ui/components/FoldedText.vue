<script setup lang="ts">
import { onMounted, ref, useTemplateRef } from 'vue'
import AppIcon from './AppIcon.vue'

/** Shows the first two lines of a long text, and the rest on demand. */
defineProps<{ text: string; label: string }>()
const open = ref(false)
const isLong = ref(false)
const content = useTemplateRef('content')
onMounted(() => (isLong.value = content.value!.scrollHeight > content.value!.clientHeight + 1))
</script>

<template>
  <div class="folded">
    <p ref="content" class="notes" :class="{ clamped: !open }">{{ text }}</p>
    <button v-if="isLong" type="button" class="icon-button" :aria-expanded="open" :aria-label="label" :title="label" @click="open = !open"><AppIcon name="next" /></button>
  </div>
</template>

<style scoped>
.folded { display: flex; align-items: flex-start; gap: 0.5rem; margin: 1rem 0; }
p { flex: 1; min-width: 0; margin: 0; color: var(--muted); }
.clamped { display: -webkit-box; overflow: hidden; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2; }
.icon { transform: rotate(90deg); }
[aria-expanded='true'] .icon { transform: rotate(-90deg); }
</style>
