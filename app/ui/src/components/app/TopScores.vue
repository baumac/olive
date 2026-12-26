<script setup lang="ts">
import { kinds, mainScoreOf, parentIdOf, parentNameOf, reviewPathOf } from '@/lib/reviewKinds'
import type { TopScore } from '@/lib/weeks'
import { kindLabels } from './kindIcons'
import ScoreLine from './ScoreLine.vue'

// TopScores is one card like a menu with the best entry of each kind. It
// has no rank numbers. See decision 00013.
defineProps<{ tops: TopScore[] }>()
</script>

<template>
  <section class="bg-card flex flex-col gap-4 rounded-2xl border p-5" aria-labelledby="top-scores-heading">
    <h3 id="top-scores-heading" class="font-serif text-[21px] leading-[26px] font-semibold">Top scores</h3>
    <ul class="flex flex-col gap-4">
      <li v-for="t in tops" :key="t.kind" class="flex flex-col gap-0.5">
        <ScoreLine v-bind="mainScoreOf(t.entry)">
          <span class="kicker w-16 shrink-0 text-sm">{{ kindLabels[t.kind] }}</span>
          <RouterLink :to="`${kinds[t.kind].path}/${parentIdOf(t.entry)}`" class="truncate font-serif text-lg font-semibold underline-offset-4 hover:underline">
            {{ parentNameOf(t.entry) }}
          </RouterLink>
        </ScoreLine>
        <p class="text-muted-foreground pl-[4.5rem] text-[13px] leading-[18px]">
          {{ t.entry.creator.name }} ·
          <RouterLink :to="reviewPathOf(t.entry)" class="underline-offset-4 hover:underline">
            <span class="sr-only">{{ parentNameOf(t.entry) }}: </span>{{ t.entry.title }}
          </RouterLink>
        </p>
      </li>
    </ul>
  </section>
</template>
