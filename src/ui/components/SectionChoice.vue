<script setup lang="ts">
import { ref, watch } from 'vue'
import { setSection } from '../../data/shopping'
import type { ItemKey } from '../../domain/itemKey'
import { SECTIONS, type Section } from '../../domain/sections'
import { act } from '../useAction'

const props = defineProps<{ itemKey: ItemKey; section: Section }>()

const chosen = ref(props.section)
watch(() => props.section, (section) => (chosen.value = section))
</script>

<template>
  <!-- A button moves the item, because arrow keys in a closed list change it at every press. -->
  <form class="move" @submit.prevent="act(() => setSection(itemKey, chosen))">
    <label>
      Store section
      <select v-model="chosen" class="field">
        <option v-for="{ id, title } in SECTIONS" :key="id" :value="id">{{ title }}</option>
      </select>
    </label>
    <button v-if="chosen !== section">Move</button>
  </form>
</template>
