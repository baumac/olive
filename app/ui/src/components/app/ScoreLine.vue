<script setup lang="ts">
import { formatScore } from '@/lib/format'

// ScoreLine is a line of a menu: the text, a dotted leader, and the
// score. See decision 00013.
defineProps<{ value: number; label: string }>()
</script>

<template>
  <div class="flex min-w-0 items-baseline gap-2">
    <div class="flex min-w-0 items-baseline gap-2"><slot /></div>
    <span class="border-muted-foreground/40 min-w-4 flex-1 translate-y-[-4px] border-b border-dotted" aria-hidden="true" />
    <span role="img" :aria-label="`${label}: ${formatScore(value)} out of 10`" class="score-numerals shrink-0 text-[17px] font-semibold">
      <span aria-hidden="true">{{ formatScore(value) }}</span>
    </span>
  </div>
</template>
