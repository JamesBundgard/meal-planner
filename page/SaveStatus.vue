<script setup lang="ts">
import { sync } from './start'

const { state, retry } = sync
</script>

<template>
  <div v-if="state.lost" class="toast" role="alert">
    The connection to your data was lost, so changes are no longer saved. Close this page and open it again.
  </div>
  <div v-else-if="state.failed" class="toast" role="alert">
    {{ state.failed === 1 ? 'One change was' : `${state.failed} changes were` }} not saved.
    <button @click="retry">Try again</button>
  </div>
  <p v-else-if="state.saving" class="saving" role="status">Saving…</p>
</template>

<style>
.saving { position: fixed; top: calc(0.5rem + env(safe-area-inset-top)); right: 0.75rem; z-index: 2; margin: 0; padding: 0.125rem 0.625rem; border: 1px solid var(--line); border-radius: 1rem; background: var(--surface); color: var(--muted); font-size: 0.8125rem; pointer-events: none; }
</style>
