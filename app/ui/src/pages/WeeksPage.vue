<script setup lang="ts">
import { CircleAlertIcon, MessageSquareIcon } from 'lucide-vue-next'
import { computed, nextTick, onMounted } from 'vue'
import WeekRow from '@/components/app/WeekRow.vue'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'
import { LoadMore } from '@/components/ui/load-more'
import { Skeleton } from '@/components/ui/skeleton'
import { usePageTitle } from '@/composables/usePageTitle'
import { useWeeks } from '@/composables/useWeeks'
import { formatCount } from '@/lib/format'

usePageTitle('All weeks')

// WeeksPage is the archive of the weeks with entries. See decision 00013.
const archive = useWeeks()
onMounted(() => void archive.reload())

const rowId = (monday: string) => `week-${monday}`

// loadMore moves the focus to the first new week. A keyboard user then
// goes on from there after the button goes away.
async function loadMore() {
  const start = archive.weeks.value.length
  await archive.loadMore()
  await nextTick()
  const first = archive.weeks.value[start]
  if (first) {
    document.getElementById(rowId(first.week.monday))?.focus()
  }
}
const status = computed(() => {
  if (archive.loading.value) {
    return 'Loading weeks'
  }
  const count = formatCount(archive.weeks.value.length, 'week')
  return archive.hasMore.value ? `${count} shown, more to load` : count
})
</script>

<template>
  <main id="main" class="mx-auto flex max-w-3xl flex-col gap-5 px-4 py-6 sm:px-6 md:py-10">
    <header class="flex flex-col gap-1.5">
      <h1 class="font-serif text-[34px] leading-10 font-semibold tracking-[-0.01em] md:text-[46px] md:leading-[50px]">All weeks</h1>
      <p class="text-muted-foreground text-[15px] leading-[22px] md:text-[17px]">The weeks with entries, the newest first.</p>
    </header>
    <p role="status" class="sr-only">{{ status }}</p>

    <Alert v-if="archive.failed.value" variant="destructive">
      <CircleAlertIcon aria-hidden="true" />
      <AlertTitle>Weeks did not load</AlertTitle>
      <AlertDescription class="flex flex-wrap items-center gap-3">
        Check your connection and try again.
        <Button variant="outline" size="sm" @click="archive.reload">Try again</Button>
      </AlertDescription>
    </Alert>
    <ul v-else-if="archive.loading.value" aria-busy="true" aria-label="Loading weeks" class="flex flex-col gap-3">
      <li v-for="n in 4" :key="n"><Skeleton class="h-24 rounded-xl" /></li>
    </ul>
    <EmptyState
      v-else-if="archive.weeks.value.length === 0"
      :icon="MessageSquareIcon"
      title="Nothing on the table yet"
      description="The first visit, cook, or tasting shows here."
    />
    <template v-else>
      <ul class="flex flex-col gap-3">
        <li v-for="w in archive.weeks.value" :id="rowId(w.week.monday)" :key="w.week.monday" tabindex="-1" class="rounded-xl">
          <WeekRow :summary="w" :in-progress="w.week.monday === archive.current.value" />
        </li>
      </ul>
      <Alert v-if="archive.moreFailed.value" variant="destructive">
        <CircleAlertIcon aria-hidden="true" />
        <AlertTitle>More weeks did not load</AlertTitle>
        <AlertDescription>Check your connection and try again.</AlertDescription>
      </Alert>
      <LoadMore :cursor="archive.hasMore.value ? 'more' : null" :loading="archive.loadingMore.value" label="Load more weeks" @load="loadMore" />
    </template>
  </main>
</template>
