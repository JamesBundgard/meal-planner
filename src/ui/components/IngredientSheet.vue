<script setup lang="ts">
import { reactive } from 'vue'
import { saveIngredient } from '../../data/ingredients'
import type { Ingredient } from '../../domain/ingredient'
import { SECTIONS } from '../../domain/sections'
import { useAction } from '../useAction'
import AppSheet from './AppSheet.vue'

const props = defineProps<{ ingredient: Ingredient }>()
const emit = defineEmits<{ close: [] }>()

const form = reactive({ ...props.ingredient, aliases: props.ingredient.aliases.join('\n') })
const { error, run } = useAction()

async function save() {
  if (await run(() => saveIngredient({ ...form, aliases: form.aliases.split('\n') }))) emit('close')
}
</script>

<template>
  <AppSheet title="Edit ingredient" @close="emit('close')">
    <form class="stack" @submit.prevent="save" @input="error = ''">
      <label>Name<input v-model="form.name" class="field" required autocomplete="off" /></label>
      <label>
        Other names
        <small>One per line. A typed line with one of these finds this ingredient.</small>
        <textarea v-model="form.aliases" class="field" rows="2" />
      </label>
      <label>
        Store section
        <select v-model="form.section" class="field"><option v-for="{ id, title } in SECTIONS" :key="id" :value="id">{{ title }}</option></select>
      </label>
      <label class="check"><input v-model="form.isStaple" type="checkbox" /> Staple, which I usually have at home</label>
      <p v-if="error" class="error" role="alert">{{ error }}</p>
      <button>Save</button>
    </form>
  </AppSheet>
</template>

<style scoped>
.stack .check { flex-direction: row; align-items: center; gap: 0.75rem; min-height: 2.75rem; font-weight: 400; }
.check input { width: 1.5rem; height: 1.5rem; accent-color: var(--accent); }
</style>
