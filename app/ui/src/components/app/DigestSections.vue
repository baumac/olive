<script setup lang="ts">
import { computed } from 'vue'
import type { WeekDigest } from '@/composables/useDigest'
import { leadOf, topScoresOf } from '@/lib/weeks'
import DigestLead from './DigestLead.vue'
import NewOnTheTable from './NewOnTheTable.vue'
import TopScores from './TopScores.vue'

// DigestSections has the parts of a digest that the home and the digest
// page share. See decision 00013.
const props = defineProps<{ digest: WeekDigest }>()

const lead = computed(() => leadOf(props.digest.entries))
const tops = computed(() => topScoresOf(props.digest.entries, lead.value))
</script>

<template>
  <div class="flex flex-col gap-6">
    <DigestLead v-if="lead" :lead="lead" />
    <TopScores v-if="tops.length > 0" :tops="tops" />
    <NewOnTheTable v-if="digest.newSubjects.length > 0" :subjects="digest.newSubjects" />
  </div>
</template>
