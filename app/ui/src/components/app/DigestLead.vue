<script setup lang="ts">
import { computed } from 'vue'
import { CoverPhoto } from '@/components/ui/cover-photo'
import { ScoreStamp } from '@/components/ui/score-stamp'
import { kinds, mainScoreOf, mainScoreOfKind, reviewPathOf } from '@/lib/reviewKinds'
import { type Lead, countOfLead } from '@/lib/weeks'
import { kindIcons } from './kindIcons'
import ScoreLine from './ScoreLine.vue'

// DigestLead is the first story of a digest. A shared lead has one line
// for each entry. See decision 00013.
const props = defineProps<{ lead: Lead }>()

const kicker = computed(() => (props.lead.shared ? `${props.lead.subject} · ${countOfLead(props.lead)}` : props.lead.subject))
const subjectPath = computed(() => `${kinds[props.lead.kind].path}/${props.lead.subjectId}`)
</script>

<template>
  <article class="flex flex-col gap-3" aria-labelledby="digest-lead-heading">
    <div class="relative">
      <CoverPhoto :photo="lead.photo" size="hero" :alt="lead.photo?.alt ?? ''" class="aspect-auto h-56 rounded-2xl sm:aspect-auto sm:h-72" />
      <ScoreStamp :value="lead.score" :label="mainScoreOfKind(lead.kind).label" class="absolute right-3 bottom-3" />
    </div>
    <div class="flex flex-col gap-2 px-0.5">
      <p class="kicker flex items-center gap-1.5">
        <component :is="kindIcons[lead.kind]" class="size-4" aria-hidden="true" />{{ kicker }}
      </p>
      <h3 id="digest-lead-heading" class="font-serif text-[26px] leading-8 font-semibold wrap-anywhere md:text-[30px] md:leading-9">
        <RouterLink :to="subjectPath" class="rounded-sm underline-offset-4 hover:underline">{{ lead.headline }}</RouterLink>
      </h3>
      <ul class="flex flex-col gap-1.5" aria-label="Entries of the lead">
        <li v-for="e in lead.entries" :key="e.id">
          <ScoreLine v-bind="mainScoreOf(e)">
            <span class="shrink-0 font-semibold">{{ e.creator.name }}</span>
            <RouterLink :to="reviewPathOf(e)" class="truncate rounded-sm underline-offset-4 hover:underline">
              <span class="sr-only">{{ lead.subject }}: </span>{{ e.title }}
            </RouterLink>
          </ScoreLine>
        </li>
      </ul>
    </div>
  </article>
</template>
