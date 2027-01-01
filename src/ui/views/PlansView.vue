<script setup lang="ts">
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import FoldButton from '../components/FoldButton.vue'
import IconButton from '../components/IconButton.vue'
import PlanCard from '../components/PlanCard.vue'
import TopBar from '../components/TopBar.vue'
import { listContents } from '../../data/collections'
import { weekFrom } from '../../domain/dates'
import { liveMeals } from '../../domain/plan'
import { formatWeek } from '../formatDates'
import { useLiveQuery } from '../useLiveQuery'
import { usePlans } from '../usePlans'

/** All plans, to fill a week from one of them. People choose a collection first. */
const route = useRoute()
const router = useRouter()
const week = computed(() => weekFrom(route.query.week))
const { fillWeek, fillWeekAtRandom } = usePlans()

const contents = useLiveQuery(listContents)
const groups = computed(() => contents.value?.filter(({ plans }) => plans.length))
const names = computed(() => new Map(contents.value?.flatMap(({ recipes }) => recipes.map(({ id, name }) => [id, name]))))
/** Those that the dice picks from: all that put something in the week, also in folded collections. */
const usable = computed(() => groups.value?.flatMap(({ plans }) => plans.filter((plan) => liveMeals(plan, names.value).length)) ?? [])

/** The open collections are in the address. So going back from a plan finds them open, and coming from the week does not. */
const opened = computed(() => [route.query.open].flat().filter((id) => typeof id === 'string'))
const fold = (id: string, isOpen: boolean) =>
  router.replace({ query: { ...route.query, open: isOpen ? [...opened.value, id] : opened.value.filter((other) => other !== id) } })
</script>

<template>
  <TopBar title="Plans" parent="/week">
    <small>for {{ formatWeek(week) }}</small>
    <template #tools><IconButton icon="random" label="Use a random plan" :disabled="!usable.length" @click="fillWeekAtRandom(usable, week)" /></template>
  </TopBar>
  <section v-for="{ collection, plans } in groups" :key="collection.id" class="part">
    <h2><FoldButton :model-value="opened.includes(collection.id)" :count="plans.length" @update:model-value="fold(collection.id, $event)">{{ collection.name }}</FoldButton></h2>
    <ul v-if="opened.includes(collection.id)" class="cards">
      <li v-for="plan in plans" :key="plan.id">
        <PlanCard :plan="plan" :names="names" :to="{ path: `/plans/${plan.id}`, query: { week } }">
          <button type="button" :aria-label="`Use ${plan.name} for the week`" @click="fillWeek(plan, week)">Use</button>
        </PlanCard>
      </li>
    </ul>
  </section>
  <p v-if="groups && !groups.length" class="empty">No plans yet. Save a week with the bookmark on the Week page, or import a file on the Recipes page.</p>
</template>
