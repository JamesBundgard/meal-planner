<script setup lang="ts">
import { computed, ref, useTemplateRef } from 'vue'
import { exportEverything, hasContent as readHasContent } from '../../data/exportLibrary'
import { CLIENT_ID } from '../../drive/auth'
import type { HomeItem } from '../../domain/home'
import { formatWeek } from '../formatDates'
import { homeAmount, homeDate } from '../formatHome'
import type { IconName } from '../icons'
import { useLibraryImport } from '../useLibraryImport'
import { useLiveQuery } from '../useLiveQuery'
import { useToday } from '../useToday'
import { count } from '../words'
import AppSheet from './AppSheet.vue'
import DriveSheet from './DriveSheet.vue'
import ExportSheet from './ExportSheet.vue'

/** Import, export and Google Drive. The page decides where the actions go. Their questions and results show here. */
const { busy, outcomes, question, weekQuestion, homeQuestion, load } = useLibraryImport()
const hasContent = useLiveQuery(readHasContent)
const driveOpen = ref(false)
const exporting = ref(false)
const input = useTemplateRef('input')
/** Without a client ID, only development says how to set it up. */
const hasDrive = Boolean(CLIENT_ID) || import.meta.env.DEV

/** Both dates, because either can be what is different. */
const describe = (item: HomeItem) =>
  [homeAmount(item) || 'no amount', homeDate({ ...item, expires: undefined }, today.value).label, item.expires && homeDate(item, today.value).label].filter(Boolean).join(', ')
const today = useToday()

const actions = computed(() => {
  const all: { icon: IconName; label: string; run: () => void }[] = [{ icon: 'import', label: 'Import files', run: () => input.value?.click() }]
  if (hasContent.value) all.push({ icon: 'export', label: 'Export everything', run: () => (exporting.value = true) })
  if (hasDrive) all.push({ icon: 'drive', label: 'Google Drive', run: () => (driveOpen.value = true) })
  return all
})
defineExpose({ actions })

async function choose() {
  const files = [...(input.value?.files ?? [])]
  if (files.length) await load(files)
  if (input.value) input.value.value = ''
}

const loadFromDrive = (name: string, text: string) => load([{ name, text: async () => text }])
</script>

<template>
  <div class="import">
    <input ref="input" type="file" accept=".json,application/json" multiple hidden :disabled="busy" @change="choose" />
    <p v-if="busy" role="status">Importing…</p>
    <ExportSheet v-if="exporting" title="Export everything" :make="exportEverything" @close="exporting = false" />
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
    <AppSheet v-if="homeQuestion" title="Replace what is at home?" @close="homeQuestion?.answer()">
      <div class="stack">
        <p class="line">This food at home is different in {{ homeQuestion.file }}:</p>
        <ul class="scroll">
          <li v-for="{ id, name, own, file } in homeQuestion.about" :key="id" class="line">
            {{ name }}
            <small class="sizes">Here: {{ describe(own) }}</small>
            <small class="sizes">In the file: {{ describe(file) }}</small>
          </li>
        </ul>
        <p>Replacing takes the amounts and dates from the file. Keep mine leaves them as they are. Food that is only here stays either way.</p>
        <div class="actions">
          <button type="button" @click="homeQuestion.answer(homeQuestion.about)">Replace</button>
          <button type="button" class="secondary" @click="homeQuestion.answer('keep')">Keep mine</button>
          <button type="button" class="secondary" @click="homeQuestion.answer()">Cancel import</button>
        </div>
      </div>
    </AppSheet>
  </div>
</template>

<style scoped>
.sizes { display: block; }
.sheet ul { margin: 0; }
.actions { flex-wrap: wrap; }
.import p { margin: 0.5rem 0; }
</style>
