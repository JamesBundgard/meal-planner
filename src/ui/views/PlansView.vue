<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import PlanCard from '../components/PlanCard.vue'
import TopBar from '../components/TopBar.vue'
import { listContents } from '../../data/collections'
import { weekFrom } from '../../domain/dates'
import { formatWeek } from '../formatDates'
import { useLiveQuery } from '../useLiveQuery'
import { usePlans } from '../usePlans'

/** All plans, to fill a week from one of them. */
const route = useRoute()
const week = computed(() => weekFrom(route.query.week))
const { fillWeek } = usePlans()

const contents = useLiveQuery(listContents)
const groups = computed(() => contents.value?.filter(({ plans }) => plans.length))
const names = computed(() => new Map(contents.value?.flatMap(({ recipes }) => recipes.map(({ id, name }) => [id, name]))))
</script>

<template>
  <TopBar title="Plans" parent="/week"><small>for {{ formatWeek(week) }}</small></TopBar>
  <section v-for="{ collection, plans } in groups" :key="collection.id">
    <h2>{{ collection.name }}</h2>
    <ul class="cards">
      <li v-for="plan in plans" :key="plan.id">
        <PlanCard :plan="plan" :names="names" :to="{ path: `/plans/${plan.id}`, query: { week } }">
          <button type="button" :aria-label="`Use ${plan.name} for the week`" @click="fillWeek(plan, week)">Use</button>
        </PlanCard>
      </li>
    </ul>
  </section>
  <p v-if="groups && !groups.length" class="empty">No plans yet. Save a week with the bookmark on the Week page, or import a file on the Recipes page.</p>
</template>
