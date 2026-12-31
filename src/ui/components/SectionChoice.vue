<script setup lang="ts">
import { SECTIONS, type Section } from '../../domain/sections'

/** The store section of an item, on one line. */
const section = defineModel<Section>({ required: true })
</script>

<template>
  <label class="section">
    Store section
    <select v-model="section">
      <option v-for="{ id, title } in SECTIONS" :key="id" :value="id">{{ title }}</option>
    </select>
  </label>
</template>

<style scoped>
.section { display: flex; align-items: center; gap: 0.75rem; min-height: 0; margin-top: 0.5rem; padding: 0; color: var(--muted); font-size: 0.875rem; font-weight: 600; white-space: nowrap; }
select { flex: 1; min-width: 0; height: 2.75rem; padding: 0 0.375rem; border: 1px solid var(--field-line); border-radius: 0.625rem; background: var(--surface); color: var(--text); font-size: 1rem; font-weight: 400; }
</style>
