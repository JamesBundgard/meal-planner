<script setup lang="ts">
import { onMounted, useTemplateRef } from 'vue'

defineProps<{ title: string }>()
const emit = defineEmits<{ close: [] }>()
const dialog = useTemplateRef('dialog')

onMounted(() => dialog.value?.showModal())
</script>

<template>
  <!-- A click on the dialog element itself is a click on the backdrop. -->
  <dialog ref="dialog" :aria-label="title" @close="emit('close')" @click.self="dialog?.close()">
    <div class="sheet">
      <header class="bar">
        <h2>{{ title }}</h2>
        <button type="button" class="secondary" @click="dialog?.close()">Close</button>
      </header>
      <slot />
    </div>
  </dialog>
</template>
