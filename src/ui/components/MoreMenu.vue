<script setup lang="ts">
import { ref, useTemplateRef, watch } from 'vue'
import IconButton from './IconButton.vue'

/** The ⋮ button with the less common actions, as MenuItem. */
defineProps<{ label: string }>()
const open = ref(false)
const root = useTemplateRef('root')

const closeOutside = (event: Event) => {
  if (!root.value?.contains(event.target as Node)) open.value = false
}
const closeOnEscape = ({ key }: KeyboardEvent) => {
  if (key !== 'Escape') return
  open.value = false
  root.value?.querySelector('button')?.focus()
}
watch(open, (_isOpen, _wasOpen, onCleanup) => {
  const listening = new AbortController()
  onCleanup(() => listening.abort())
  if (!open.value) return
  document.addEventListener('pointerdown', closeOutside, listening)
  document.addEventListener('focusin', closeOutside, listening)
  // On the page, because not every browser gives a pressed button the focus.
  document.addEventListener('keydown', closeOnEscape, listening)
})
</script>

<template>
  <div ref="root" class="more">
    <IconButton icon="more" :label="label" :aria-expanded="open" @click="open = !open" />
    <div v-if="open" class="menu" @click="open = false"><slot /></div>
  </div>
</template>

<style scoped>
.more { position: relative; }
.menu { position: absolute; top: 100%; right: 0; z-index: 2; min-width: 13rem; max-width: calc(100vw - 2rem); padding: 0.375rem; border: 1px solid var(--line); border-radius: 0.75rem; background: var(--surface); box-shadow: 0 4px 16px #0003; }
</style>
