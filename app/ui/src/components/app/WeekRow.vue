<script setup lang="ts">
import { computed } from 'vue'
import { CoverPhoto } from '@/components/ui/cover-photo'
import { type WeekSummary, countsOf, countsText, leadOf, weekTitle } from '@/lib/weeks'
import { kindIcons } from './kindIcons'

// WeekRow is one week of the archive. It has no score. See decision 00013.
const props = defineProps<{ summary: WeekSummary; inProgress: boolean }>()

const lead = computed(() => leadOf(props.summary.entries))
const counts = computed(() => {
  const text = countsText(countsOf(props.summary.entries), false)
  return props.inProgress ? `${text} so far` : text
})
</script>

<template>
  <article class="bg-card relative flex items-center gap-3.5 rounded-xl border p-3 pr-3.5">
    <div class="bg-accent text-primary flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-lg">
      <CoverPhoto v-if="lead?.photo" :photo="lead.photo" size="card" class="aspect-square size-16" />
      <component :is="kindIcons[lead.kind]" v-else-if="lead" class="size-6" aria-hidden="true" />
    </div>
    <div class="flex min-w-0 flex-1 flex-col gap-0.5">
      <p v-if="inProgress" class="bg-accent text-accent-foreground self-start rounded-full px-2.5 py-0.5 text-xs font-semibold">In progress</p>
      <h2 class="font-serif text-lg leading-[23px] font-semibold">
        <RouterLink :to="`/weeks/${summary.week.monday}`" class="rounded-sm after:absolute after:inset-0 after:rounded-xl">
          {{ weekTitle(summary.week.monday) }}
        </RouterLink>
      </h2>
      <p class="text-muted-foreground text-[13px] leading-[18px]">{{ counts }}</p>
      <p v-if="lead" class="text-[15px] leading-[22px] wrap-anywhere">{{ lead.headline }}</p>
    </div>
  </article>
</template>
