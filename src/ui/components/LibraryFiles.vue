<script setup lang="ts">
import { ref } from 'vue'
import { exportEverything, hasContent as readHasContent } from '../../data/exportLibrary'
import { CLIENT_ID } from '../../drive/auth'
import { formatWeek } from '../formatDates'
import { useLibraryImport } from '../useLibraryImport'
import { useLiveQuery } from '../useLiveQuery'
import { count } from '../words'
import AppSheet from './AppSheet.vue'
import DriveSheet from './DriveSheet.vue'
import ExportButton from './ExportButton.vue'

const { busy, outcomes, question, weekQuestion, load } = useLibraryImport()
const hasContent = useLiveQuery(readHasContent)
const driveOpen = ref(false)
/** Without a client ID, only development says how to set it up. */
const hasDrive = Boolean(CLIENT_ID) || import.meta.env.DEV

async function choose(event: Event) {
  const input = event.target as HTMLInputElement
  const files = [...(input.files ?? [])]
  if (files.length) await load(files)
  input.value = ''
}

const loadFromDrive = (name: string, text: string) => load([{ name, text: async () => text }])
</script>

<template>
  <div class="import">
    <div class="actions">
      <label class="button secondary">
        {{ busy ? 'Importing…' : 'Import files' }}
        <input type="file" accept=".json,application/json" multiple :disabled="busy" @change="choose" />
      </label>
      <ExportButton v-if="hasContent" label="Export everything" title="Export everything" :make="exportEverything" />
      <button v-if="hasDrive" type="button" class="secondary" @click="driveOpen = true">Google Drive</button>
    </div>
    <DriveSheet v-if="driveOpen" :load="loadFromDrive" @close="driveOpen = false" />
    <div v-for="(outcome, index) in outcomes" :key="index" role="status">
      <p v-if="outcomes.length > 1" class="line"><strong>{{ outcome.file }}</strong></p>
      <p v-if="outcome.error" class="error" role="alert">{{ outcome.error }}</p>
      <p v-for="line in outcome.lines" :key="line">{{ line }}</p>
      <template v-if="outcome.renamed.length">
        <p>Renamed, because you have a different recipe with the same name:</p>
        <ul>
          <li v-for="name in outcome.renamed" :key="name" class="line">{{ name }}</li>
        </ul>
      </template>
    </div>
    <AppSheet v-if="question" title="Overwrite what you have?" @close="question?.answer()">
      <div class="stack">
        <p class="line">{{ question.file }} has different versions of these:</p>
        <div class="scroll">
          <template v-if="question.about.plans.length">
            <h3>Plans</h3>
            <ul>
              <li v-for="{ id, name, newName, newCollection } in question.about.plans" :key="id" class="line">
                {{ name }}<small v-if="newName"> becomes “{{ newName }}”</small><small v-if="newCollection"> moves to “{{ newCollection }}”</small>
              </li>
            </ul>
          </template>
          <template v-if="question.about.recipes.length">
            <h3>Recipes</h3>
            <ul>
              <li v-for="{ id, name, newName, newCollection } in question.about.recipes" :key="id" class="line">
                {{ name }}<small v-if="newName"> becomes “{{ newName }}”</small><small v-if="newCollection"> moves to “{{ newCollection }}”</small>
              </li>
            </ul>
          </template>
        </div>
        <p>
          Overwriting replaces your changes to them<template v-if="question.about.plans.length">, and to the recipes in these plans</template>.
          <template v-if="question.about.canKeep">Keep mine leaves them as they are and adds only what is new.</template>
        </p>
        <div class="actions">
          <button type="button" @click="question.answer(question.about)">Overwrite</button>
          <button v-if="question.about.canKeep" type="button" class="secondary" @click="question.answer('keep')">Keep mine</button>
          <button type="button" class="secondary" @click="question.answer()">Cancel</button>
        </div>
      </div>
    </AppSheet>
    <AppSheet v-if="weekQuestion" title="Replace your weeks?" @close="weekQuestion?.answer()">
      <div class="stack">
        <p class="line">These weeks are different in {{ weekQuestion.file }}:</p>
        <ul class="scroll">
          <li v-for="{ start, own, file } in weekQuestion.about" :key="start" class="line">
            {{ formatWeek(start) }}
            <small class="sizes">Here: {{ count(own.meals, 'meal') }}, {{ own.ticked }} ticked</small>
            <small class="sizes">In the file: {{ count(file.meals, 'meal') }}, {{ file.ticked }} ticked</small>
          </li>
        </ul>
        <p>Replacing swaps the meals and the ticks on the shopping list of these weeks for those in the file. Keep mine leaves both as they are. Your decision about recipes and plans stays the same.</p>
        <div class="actions">
          <button type="button" @click="weekQuestion.answer(weekQuestion.about)">Replace</button>
          <button type="button" class="secondary" @click="weekQuestion.answer('keep')">Keep mine</button>
          <button type="button" class="secondary" @click="weekQuestion.answer()">Cancel import</button>
        </div>
      </div>
    </AppSheet>
  </div>
</template>

<style scoped>
.sizes { display: block; }
.sheet ul { margin: 0; }
.actions { flex-wrap: wrap; }
</style>
