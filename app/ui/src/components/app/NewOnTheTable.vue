<script setup lang="ts">
import { computed } from 'vue'
import { kinds } from '@/lib/reviewKinds'
import type { NewSubject } from '@/lib/weeks'
import { kindIcons } from './kindIcons'

// NewOnTheTable has the subjects that users added in the week. See
// decision 00013.
const props = defineProps<{ subjects: NewSubject[] }>()

const maxChips = 6
const shown = computed(() => props.subjects.slice(0, maxChips))
const more = computed(() => props.subjects.length - shown.value.length)
</script>

<template>
  <section class="flex flex-col gap-3" aria-labelledby="new-on-the-table-heading">
    <h3 id="new-on-the-table-heading" class="font-serif text-[21px] leading-[26px] font-semibold">New on the table</h3>
    <ul class="flex flex-wrap items-center gap-2">
      <li v-for="s in shown" :key="`${s.kind}-${s.subject.id}`">
        <RouterLink
          :to="`${kinds[s.kind].path}/${s.subject.id}`"
          class="bg-accent text-accent-foreground inline-flex min-h-11 items-center gap-1.5 rounded-full px-4 text-sm font-semibold wrap-anywhere"
        >
          <component :is="kindIcons[s.kind]" class="size-4 shrink-0" aria-hidden="true" />{{ s.subject.name }}
        </RouterLink>
      </li>
      <li v-if="more > 0" class="text-muted-foreground text-sm">and {{ more }} more</li>
    </ul>
  </section>
</template>
