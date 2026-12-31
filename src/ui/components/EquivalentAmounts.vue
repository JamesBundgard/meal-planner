<script setup lang="ts">
import type { Equivalent } from '../formatAmounts'

defineProps<{ equivalents: Equivalent[] }>()
</script>

<template>
  <template v-if="equivalents.length">
    <dt>{{ equivalents[0]!.system === 'metric' ? 'In metric' : 'In US units' }}</dt>
    <dd v-for="{ from, to } in equivalents" :key="from">{{ from }} ≈ {{ to }}</dd>
  </template>
</template>
