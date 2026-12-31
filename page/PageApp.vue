<script setup lang="ts">
import App from '../src/App.vue'
import AskSheet from './AskSheet.vue'
import SaveStatus from './SaveStatus.vue'
import { sync } from './start'

const { state } = sync
</script>

<template>
  <template v-if="state.phase === 'ready'">
    <App :status="SaveStatus" />
    <AskSheet />
  </template>
  <main v-else class="start">
    <h1>Meal planner</h1>
    <p v-if="state.phase === 'unavailable'" role="alert">
      Your meals can't be reached, so there is nothing to show, and nothing could be saved. Check that you are signed in
      to Claude, then close this page and open it again.
    </p>
    <template v-else>
      <p role="status">Loading your meals…</p>
      <p v-if="state.slow" role="alert">Your data hasn't arrived yet. Check your connection. This page keeps trying.</p>
    </template>
  </main>
</template>

<style>
main.start { margin-inline: auto; }
</style>
