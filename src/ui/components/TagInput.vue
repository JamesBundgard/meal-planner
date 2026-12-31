<script setup lang="ts">
import { computed, ref } from 'vue'
import { cleanTags, hasTags, tagKey } from '../../domain/tags'

/** `known` are the tags that recipes already have. */
const props = defineProps<{ known: string[] }>()
const tags = defineModel<string[]>({ required: true })
const text = ref('')

const offered = computed(() => props.known.filter((tag) => tagKey(tag).includes(tagKey(text.value)) && !hasTags({ tags: tags.value }, [tag])))

function add(added: string) {
  tags.value = cleanTags([...tags.value, ...added.split(',')], [...tags.value, ...props.known])
  text.value = ''
}

/** Adds what is still being typed. For whoever saves the recipe. */
const finish = () => add(text.value)
defineExpose({ finish })
</script>

<template>
  <fieldset>
    <legend>Tags</legend>
    <div v-if="tags.length" class="chips">
      <button v-for="tag in tags" :key="tag" type="button" class="chip" aria-pressed="true" :aria-label="`Remove ${tag}`" @click="tags = tags.filter((other) => other !== tag)">
        {{ tag }} <span aria-hidden="true">✕</span>
      </button>
    </div>
    <div class="new">
      <input v-model="text" class="field" aria-label="Add a tag" placeholder="Add a tag" autocomplete="off" autocapitalize="words" enterkeyhint="done" @keydown.enter.prevent="finish" />
      <button v-if="text.trim()" type="button" class="secondary" @click="finish">Add</button>
    </div>
    <div v-if="offered.length" class="chips" role="group" aria-label="Tags in use">
      <button v-for="tag in offered" :key="tag" type="button" class="chip" @click="add(tag)">+ {{ tag }}</button>
    </div>
  </fieldset>
</template>

<style scoped>
fieldset { min-width: 0; margin: 0; padding: 0; border: 0; }
legend { padding: 0; font-weight: 600; }
.chips { margin-top: 0.5rem; }
.new { display: flex; gap: 0.5rem; margin-top: 0.5rem; }
</style>
