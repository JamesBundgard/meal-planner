<script setup lang="ts">
import { onMounted, useTemplateRef } from 'vue'
import IconButton from './IconButton.vue'

defineProps<{ title: string }>()
const emit = defineEmits<{ close: [] }>()
const dialog = useTemplateRef('dialog')

onMounted(() => dialog.value?.showModal())
</script>

<template>
  <!-- A click on the dialog element itself is a click on the backdrop. -->
  <dialog ref="dialog" :aria-label="title" @close="emit('close')" @click.self="dialog?.close()">
    <div class="sheet">
      <header class="top">
        <h2>{{ title }}</h2>
        <div class="tools"><IconButton icon="close" label="Close" @click="dialog?.close()" /></div>
      </header>
      <slot />
    </div>
  </dialog>
</template>
