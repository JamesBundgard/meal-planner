<script setup lang="ts">
import { computed, nextTick, ref, useTemplateRef } from 'vue'
import { checkTyped, removeTyped, renameTyped, type ListedTyped } from '../../data/shopping'
import { readLine } from '../../domain/parseLine'
import { toTotal } from '../../domain/totals'
import { convertAmounts } from '../formatAmounts'
import { act } from '../useAction'
import EquivalentAmounts from './EquivalentAmounts.vue'
import SectionChoice from './SectionChoice.vue'
import ShoppingRow from './ShoppingRow.vue'

const props = defineProps<{ item: ListedTyped }>()

const equivalents = computed(() => readLine(props.item.text).flatMap(({ amount, equivalent }) => (amount ? convertAmounts([toTotal(amount, equivalent)]) : [])))
const draft = ref<string>()
const field = useTemplateRef('field')

async function edit() {
  draft.value = props.item.text
  await nextTick()
  field.value?.focus()
}

async function save() {
  if (await act(() => renameTyped(props.item.id, draft.value ?? ''))) draft.value = undefined
}
</script>

<template>
  <ShoppingRow :id="item.id" :title="item.text" :checked="item.checked" :toggle="() => act(() => checkTyped(item.id, !item.checked))">
    <dl v-if="equivalents.length"><EquivalentAmounts :equivalents="equivalents" /></dl>
    <form v-if="draft !== undefined" @submit.prevent="save" @keydown.esc="draft = undefined">
      <input ref="field" v-model="draft" aria-label="Item" autocomplete="off" enterkeyhint="done" />
      <button>Save</button>
    </form>
    <template v-else>
      <SectionChoice :item-key="item.key" :section="item.section" />
      <div class="actions">
        <button type="button" class="secondary" @click="edit">Edit</button>
        <button type="button" class="secondary" @click="act(() => removeTyped(item.id))">Remove</button>
      </div>
    </template>
  </ShoppingRow>
</template>
