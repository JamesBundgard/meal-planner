<script setup lang="ts">
import { computed } from 'vue'
import { readDetails, setStaple, takeOff, type ListedItem } from '../../data/shopping'
import { convertAmounts, formatAmounts, otherAmounts } from '../formatAmounts'
import { act } from '../useAction'
import { useLiveQuery } from '../useLiveQuery'
import EquivalentAmounts from './EquivalentAmounts.vue'
import SectionChoice from './SectionChoice.vue'

const props = defineProps<{ item: ListedItem }>()

const details = useLiveQuery(() => readDetails(props.item.week, props.item.key), () => props.item)
const equivalents = computed(() => (props.item.isStaple ? [] : convertAmounts(props.item.amounts)))
const others = computed(() => (props.item.isStaple ? [] : otherAmounts(props.item.amounts)))
const uses = computed(() =>
  details.value?.uses.map(({ recipe, recipeId, servings, amounts }) => ({
    id: recipeId ?? recipe,
    recipe,
    // The recipe page takes whole servings only.
    link: recipeId && `/recipes/${recipeId}${Number.isInteger(servings) ? `?servings=${servings}` : ''}`,
    // Some recipes only ask for "extra for serving".
    amount: props.item.isStaple || !amounts.length ? '' : formatAmounts(amounts, true) || 'no set amount',
  })),
)
</script>

<template>
  <template v-if="details">
    <dl>
      <dt>Used in</dt>
      <dd v-for="use in uses" :key="use.id">
        <RouterLink v-if="use.link" :to="use.link">{{ use.recipe }}</RouterLink>
        <template v-else>{{ use.recipe }} (deleted)</template>
        <template v-if="use.amount">: {{ use.amount }}</template>
      </dd>
      <template v-if="details.substitutions.length">
        <dt>Substitutions</dt>
        <dd v-for="{ text, recipe } in details.substitutions" :key="recipe + text">{{ text }} <small>in {{ recipe }}</small></dd>
      </template>
      <template v-if="others.length">
        <dt>Equivalent</dt>
        <dd v-for="{ from, to } in others" :key="from">{{ from }} = {{ to }}</dd>
      </template>
      <EquivalentAmounts :equivalents="equivalents" />
      <template v-if="details.notes.length">
        <dt>Notes</dt>
        <dd v-for="{ text, recipe } in details.notes" :key="recipe + text">{{ text }} <small>in {{ recipe }}</small></dd>
      </template>
    </dl>
    <SectionChoice v-if="!item.isStaple" :item-key="item.key" :section="item.section" />
    <div class="actions">
      <button type="button" class="secondary" @click="act(() => setStaple(item.key, !item.isStaple))">
        {{ item.isStaple ? 'Not a staple' : 'Mark as a staple' }}
      </button>
      <button type="button" class="secondary" @click="act(() => takeOff(item.week, item.key))">Remove</button>
    </div>
  </template>
</template>
