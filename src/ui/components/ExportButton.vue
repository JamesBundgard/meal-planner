<script setup lang="ts">
import { computed, ref, shallowRef } from 'vue'
import { toBlob, type LibraryFile } from '../../data/exportLibrary'
import { UserError } from '../../domain/userError'
import { useAction } from '../useAction'
import { count, formatSize } from '../words'
import AppSheet from './AppSheet.vue'

const props = defineProps<{ label: string; title: string; make: () => Promise<LibraryFile | null> }>()

const open = ref(false)
const file = shallowRef<LibraryFile & { data: Blob }>()
const { error, run } = useAction('The file could not be prepared. Close this and try again.')
const saved = ref(false)

const contents = computed(() => {
  if (!file.value) return ''
  const { recipes, images, plans, weeks, typedItems } = file.value.library
  const parts = [
    plans.length && count(plans.length, 'plan'), count(recipes.length, 'recipe'), count(Object.keys(images).length, 'picture'),
    weeks?.length && count(weeks.length, 'week'), typedItems?.length && count(typedItems.length, 'typed shopping item'),
  ].filter(Boolean)
  return `${parts.join(', ')} (${formatSize(file.value.data.size)})`
})

async function prepare() {
  open.value = true
  file.value = undefined
  saved.value = false
  await run(async () => {
    const made = await props.make()
    if (!made) throw new UserError('This no longer exists, so there is nothing to export.')
    file.value = { ...made, data: toBlob(made.library) }
  })
}

function save() {
  if (!file.value) return
  const url = URL.createObjectURL(file.value.data)
  const link = document.createElement('a')
  link.href = url
  link.download = file.value.filename
  link.click()
  // Some browsers read the file only after a while.
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
  saved.value = true
}
</script>

<template>
  <button type="button" class="secondary" @click="prepare">{{ label }}</button>
  <AppSheet v-if="open" :title="title" @close="open = false">
    <div class="stack">
      <template v-if="file">
        <p class="line">{{ file.filename }}<br /><small>{{ contents }}</small></p>
        <p v-if="!file.library.weeks">Your weeks and shopping lists are not in this file. They are in an export of everything.</p>
        <button type="button" @click="save">Save file</button>
        <p v-if="saved" role="status">Your browser is downloading the file.</p>
      </template>
      <p v-else-if="!error" role="status">Preparing the file…</p>
      <p v-else class="error" role="alert">{{ error }}</p>
    </div>
  </AppSheet>
</template>
