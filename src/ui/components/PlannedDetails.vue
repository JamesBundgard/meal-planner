<script setup lang="ts">
import { computed } from 'vue'
import { readDetails, type ListedItem } from '../../data/shopping'
import { convertAmounts, formatAmounts, otherAmounts } from '../formatAmounts'
import { useLiveQuery } from '../useLiveQuery'
import EquivalentAmounts from './EquivalentAmounts.vue'

const props = defineProps<{ item: ListedItem }>()

const details = useLiveQuery(() => readDetails(props.item.week, props.item.key), () => props.item)
/** The amount of a staple only matters when someone chose it. */
const isOpenAmount = computed(() => props.item.isStaple && !props.item.planned)
const equivalents = computed(() => (isOpenAmount.value ? [] : convertAmounts(props.item.amounts)))
const others = computed(() => (isOpenAmount.value ? [] : otherAmounts(props.item.amounts)))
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
  <dl v-if="details">
    <template v-if="item.planned">
      <dt>Planned</dt>
      <dd>{{ formatAmounts(item.planned) || 'no set amount' }}</dd>
    </template>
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
</template>
