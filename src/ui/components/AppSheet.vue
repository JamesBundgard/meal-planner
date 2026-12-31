<script setup lang="ts">
import { onMounted, useTemplateRef } from 'vue'
import IconButton from './IconButton.vue'

/** The slot `tools` is for buttons beside the one that closes the sheet. */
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
        <div class="tools">
          <slot name="tools" />
          <!-- An opened sheet gives the focus to the first button. This one does no harm when people press Enter. -->
          <IconButton icon="close" label="Close" autofocus @click="dialog?.close()" />
        </div>
      </header>
      <slot />
    </div>
  </dialog>
</template>
