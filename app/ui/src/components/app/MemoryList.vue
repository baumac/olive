<script setup lang="ts">
import { type MemoryYear, memoryHeading, memoryRangeText } from '@/lib/weeks'
import EntryCard from './EntryCard.vue'

// MemoryList shows the entries of the same week in earlier years. The home
// names the years. A digest page shows their dates. See decision 00013.
const props = defineProps<{ years: MemoryYear[]; headings: 'years' | 'dates' }>()

const headingOf = (y: MemoryYear) => (props.headings === 'years' ? memoryHeading(y.yearsBack) : memoryRangeText(y.range))
</script>

<template>
  <section class="flex flex-col gap-4" aria-labelledby="memories-heading">
    <h2 id="memories-heading" class="font-serif text-[26px] leading-8 font-semibold">Memories</h2>
    <section v-for="y in years" :key="y.yearsBack" class="flex flex-col gap-3" :aria-labelledby="`memories-${y.yearsBack}`">
      <h3 :id="`memories-${y.yearsBack}`" class="kicker">{{ headingOf(y) }}</h3>
      <ul class="flex flex-col gap-3">
        <li v-for="m in y.memories" :key="m.entry.id">
          <EntryCard :review="m.entry" variant="row" :tag="m.onThisDay ? 'On this day' : undefined" />
        </li>
      </ul>
    </section>
  </section>
</template>
