<script setup lang="ts">
import { ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { endMessage, message } from '../message'
import IconButton from './IconButton.vue'

const route = useRoute()
/** The mouse or the keyboard is on its button, so it stays. */
const isPointedAt = ref(false)
const hasFocus = ref(false)

watch([message, isPointedAt, hasFocus], (_now, _before, onCleanup) => {
  if (!message.value) isPointedAt.value = hasFocus.value = false
  else if (!isPointedAt.value && !hasFocus.value) {
    // Reading and then pressing something takes longer than reading.
    const timer = setTimeout(endMessage, message.value.action ? 8000 : 4000)
    onCleanup(() => clearTimeout(timer))
  }
})
// An action is about what was on screen.
watch(() => route.fullPath, () => message.value?.action && endMessage())

/** A tap gives the focus to a button too, but nobody takes it away again. */
const onFocus = (event: FocusEvent) => (hasFocus.value = (event.target as Element).matches(':focus-visible'))
</script>

<template>
  <div :class="{ 'toast done': message, acting: message?.action }" @pointerenter="isPointedAt = true" @pointerleave="isPointedAt = false" @focusin="onFocus" @focusout="hasFocus = false">
    <!-- Always there, so that screen readers notice what comes into it. -->
    <p role="status">{{ message?.text }}</p>
    <IconButton v-if="message?.action" :icon="message.action.icon" :label="message.action.label" @click="message.action.run()" />
  </div>
</template>

<style scoped>
p { flex: 1; min-width: 0; margin: 0; overflow-wrap: anywhere; }
.acting { padding-block: 0.1875rem; padding-right: 0.25rem; }
.icon-button { color: inherit; }
.icon-button:focus-visible { outline-color: currentColor; outline-offset: -4px; }
</style>
