<script setup lang="ts">
import { computed, onMounted, ref, shallowRef } from 'vue'
import { exportToDrive, findBackup, importFromDrive, readKnown, type Question } from '../../drive/backup'
import { AccessError, CLIENT_ID, connect, disconnect, isConnected, loadGoogle } from '../../drive/auth'
import type { DriveFile } from '../../drive/files'
import { messageFor } from '../useAction'
import { formatSize } from '../words'
import AppSheet from './AppSheet.vue'

/** `load` imports a file and says whether that was done. */
const props = defineProps<{ load: (name: string, text: string) => Promise<boolean> }>()
const emit = defineEmits<{ close: [] }>()

const loaded = ref(false)
const connected = ref(isConnected())
/** Undefined until Drive has been asked, and null when it has none. */
const file = shallowRef<DriveFile | null>()
const question = shallowRef<Question>()
const busy = ref('')
/** From 0 to 1, once it is known. */
const progress = ref<number>()
const error = ref('')
const done = ref('')
const exportedAt = ref(readKnown()?.exportedAt)

const formatTime = (time: string) => new Date(time).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
const describe = ({ modifiedTime, size }: DriveFile) => `${formatTime(modifiedTime)}, ${formatSize(Number(size))}`
const percent = computed(() => (progress.value === undefined ? '' : ` ${Math.floor(progress.value * 100)}%`))

/** Runs one step at a time and shows what went wrong. */
async function attempt(label: string, action: () => Promise<void>) {
  busy.value = label
  progress.value = undefined
  error.value = done.value = ''
  try {
    await action()
  } catch (cause) {
    if (cause instanceof AccessError) question.value = undefined
    error.value = messageFor(cause, 'That did not work. Try again.')
  }
  busy.value = ''
  connected.value = isConnected()
}

const prepare = () =>
  attempt('Loading…', async () => {
    await loadGoogle()
    loaded.value = true
    if (isConnected()) await look()
  })
onMounted(() => CLIENT_ID && prepare())

async function look() {
  file.value = undefined
  file.value = (await findBackup()) ?? null
}

/** `connect` comes first and without a pause, or the browser blocks Google's window. */
const start = () =>
  attempt('Waiting for Google’s window…', async () => {
    await connect()
    connected.value = true
    busy.value = 'Looking in Google Drive…'
    await look()
  })

const save = (agreed?: DriveFile) =>
  attempt('Exporting…', async () => {
    question.value = undefined
    const result = await exportToDrive((part) => (progress.value = part), agreed)
    if ('reason' in result) {
      question.value = result
      file.value = result.file
      return
    }
    file.value = result
    exportedAt.value = readKnown()?.exportedAt
    done.value = 'Exported to Google Drive.'
  })

const load = () =>
  attempt('Importing…', async () => {
    question.value = undefined
    await look()
    if (!file.value) return
    await importFromDrive(file.value, (part) => (progress.value = part), (text) => props.load(file.value!.name, text))
    emit('close')
  })

const leave = () =>
  attempt('Disconnecting…', async () => {
    question.value = undefined
    file.value = undefined
    await disconnect()
    done.value = 'Disconnected. Your file is still in Google Drive.'
  })
</script>

<template>
  <AppSheet title="Google Drive" @close="emit('close')">
    <div class="stack">
      <p v-if="!CLIENT_ID">Google Drive needs a client ID from Google first. “Google Drive” in README.md says how to get one and where to put it.</p>
      <template v-else>
        <template v-if="connected && file !== undefined">
          <p v-if="file">In Google Drive: {{ file.name }}<br /><small>{{ describe(file) }}</small></p>
          <p v-else>There is no export from this app in your Google Drive yet.</p>
        </template>
        <p v-else-if="!connected">Keeps your recipes, pictures, plans, collections, weeks, shopping lists and the food at home in one file in your Google Drive. The app can only see files that it made itself.</p>
        <p v-if="exportedAt"><small>Last exported from this browser: {{ formatTime(exportedAt) }}</small></p>
        <p v-else-if="connected"><small>Never exported from this browser.</small></p>

        <div v-if="busy" role="status">
          {{ busy }}{{ percent }}
          <progress v-if="progress !== undefined" :value="progress" :aria-label="busy" />
        </div>
        <p v-if="error" class="error" role="alert">{{ error }}</p>
        <p v-if="done" role="status">{{ done }}</p>

        <template v-if="question && !busy">
          <p v-if="question.reason === 'empty'" role="alert">There is nothing in this browser. Replace the file from {{ describe(question.file) }} with an empty one?</p>
          <p v-else role="alert">This browser has not seen the file from {{ describe(question.file) }}. It may hold things that are not here. Replace it?</p>
          <div class="actions">
            <button type="button" @click="save(question.file)">Replace it</button>
            <button type="button" class="secondary" @click="question = undefined">Cancel</button>
          </div>
        </template>
        <button v-else-if="!loaded" type="button" :disabled="Boolean(busy)" @click="prepare">Try again</button>
        <button v-else-if="!connected" type="button" :disabled="Boolean(busy)" @click="start">Connect Google Drive</button>
        <button v-else-if="file === undefined" type="button" :disabled="Boolean(busy)" @click="attempt('Looking in Google Drive…', look)">Try again</button>
        <div v-else class="actions">
          <button type="button" :disabled="Boolean(busy)" @click="save()">Export</button>
          <button v-if="file" type="button" class="secondary" :disabled="Boolean(busy)" @click="load">Import</button>
          <button type="button" class="secondary" :disabled="Boolean(busy)" @click="leave">Disconnect</button>
        </div>
      </template>
    </div>
  </AppSheet>
</template>

<style scoped>
.actions { flex-wrap: wrap; }
p { overflow-wrap: anywhere; }
progress { display: block; width: 100%; margin-top: 0.5rem; accent-color: var(--accent); }
</style>
