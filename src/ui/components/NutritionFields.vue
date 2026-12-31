<script setup lang="ts">
import { nextTick, ref } from 'vue'
import { NUTRIENTS, type NutrientId } from '../../domain/nutrition'

/** An empty field is '', which means that the value is not known. */
const values = defineModel<Record<NutrientId, number | ''>>({ required: true })
const open = ref(NUTRIENTS.some(({ id }) => values.value[id] !== ''))

/** The browser can't point at a mistake in a field that is folded away. */
async function showMistake(event: Event) {
  if (open.value) return
  open.value = true
  await nextTick()
  ;(event.target as HTMLInputElement).reportValidity()
}
</script>

<template>
  <details :open="open" @toggle="open = ($event.target as HTMLDetailsElement).open" @invalid.capture="showMistake">
    <summary>Nutrition per serving (optional)</summary>
    <p class="empty">Leave a field empty when you don't know the value.</p>
    <div class="fields">
      <label v-for="{ id, label, unit } in NUTRIENTS" :key="id">
        {{ label }}, {{ unit }}
        <input v-model.number="values[id]" class="field" type="number" inputmode="decimal" min="0" step="any" />
      </label>
    </div>
  </details>
</template>

<style scoped>
summary { padding: 0.75rem 0; font-weight: 600; cursor: pointer; }
p { margin: 0 0 0.75rem; }
.fields { grid-template-columns: repeat(auto-fill, minmax(8.5rem, 1fr)); }
</style>
