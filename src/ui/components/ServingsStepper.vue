<script setup lang="ts">
const servings = defineModel<number>({ required: true })
defineProps<{ label: string }>()
</script>

<template>
  <div class="stepper" role="group" aria-label="Servings">
    <button type="button" class="secondary" aria-label="Fewer servings" title="Fewer servings" :disabled="servings <= 1" @click="servings--">−</button>
    <output>{{ label }}</output>
    <button type="button" class="secondary" aria-label="More servings" title="More servings" :disabled="servings >= 99" @click="servings++">+</button>
  </div>
</template>
