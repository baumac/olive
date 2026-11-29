<script setup lang="ts">
import { CircleAlertIcon, MessageSquareIcon } from 'lucide-vue-next'
import { computed } from 'vue'
import DigestSections from '@/components/app/DigestSections.vue'
import EntryCard from '@/components/app/EntryCard.vue'
import MemoryList from '@/components/app/MemoryList.vue'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'
import { Skeleton } from '@/components/ui/skeleton'
import { loadHome, useDigest } from '@/composables/useDigest'
import { usePageTitle } from '@/composables/usePageTitle'
import { formatCount } from '@/lib/format'
import { currentUser } from '@/lib/session'
import { countsOf, countsText, previousWeek, todayText, weekRange, weekTitle } from '@/lib/weeks'

usePageTitle('On the table')

// The home shows the current week so far and the last finished digest.
// See decision 00013.
const home = useDigest(loadHome)
const data = home.data
const clock = home.clock

// thisWeekRows is the number of entries of the current week on the home.
const thisWeekRows = 5
const thisWeek = computed(() => data.value?.thisWeek ?? [])
const digest = computed(() => data.value?.digest ?? null)
const digestHeading = computed(() => {
  const d = digest.value
  if (!d) {
    return ''
  }
  if (d.week.monday === previousWeek(clock.value.current, clock.value.zone).monday) {
    return 'Last week'
  }
  return weekTitle(d.week.monday, d.week.monday.slice(0, 4) !== clock.value.current.monday.slice(0, 4))
})
const digestLine = computed(() => {
  const d = digest.value
  return d ? [weekRange(d.week.monday), countsText(countsOf(d.entries, d.newSubjects.length))].filter(Boolean).join(' · ') : ''
})

const status = computed(() => {
  if (home.loading.value) {
    return 'Loading entries'
  }
  return `${formatCount(thisWeek.value.length, 'entry', 'entries')} this week`
})
</script>

<template>
  <main id="main" class="mx-auto flex max-w-3xl flex-col gap-6 px-4 py-6 sm:px-6 md:py-10">
    <header class="flex flex-col gap-1.5">
      <p class="text-muted-foreground text-sm font-semibold [font-variant-caps:all-small-caps] tracking-[0.08em]">{{ todayText(clock.today) }}</p>
      <h1 class="font-serif text-[34px] leading-10 font-semibold tracking-[-0.01em] md:text-[46px] md:leading-[50px]">On the table</h1>
      <p class="text-muted-foreground text-[15px] leading-[22px] md:text-[17px]">What everyone ate, cooked, and tasted lately.</p>
    </header>
    <p v-if="!currentUser" class="text-muted-foreground max-w-2xl">
      These are the latest visits, cooks, and tastings of a small group of friends and family. Each score goes from 1 to 10, and a higher
      score is always better.
      <RouterLink to="/sign-up" class="text-foreground font-medium underline underline-offset-4">Sign up</RouterLink>
      to add your own.
    </p>
    <p role="status" class="sr-only">{{ status }}</p>

    <Alert v-if="home.failed.value" variant="destructive">
      <CircleAlertIcon aria-hidden="true" />
      <AlertTitle>Entries did not load</AlertTitle>
      <AlertDescription class="flex flex-wrap items-center gap-3">
        Check your connection and try again.
        <Button variant="outline" size="sm" @click="home.reload">Try again</Button>
      </AlertDescription>
    </Alert>
    <ul v-else-if="home.loading.value || !data" aria-busy="true" aria-label="Loading entries" class="flex flex-col gap-5">
      <li v-for="n in 3" :key="n"><Skeleton class="h-40 rounded-2xl" /></li>
    </ul>
    <EmptyState
      v-else-if="!data.hasEntries"
      :icon="MessageSquareIcon"
      title="Nothing on the table yet"
      description="The first visit, cook, or tasting shows here."
    >
      <template v-if="currentUser" #action>
        <Button as-child><RouterLink to="/reviews/new">Add review</RouterLink></Button>
      </template>
    </EmptyState>
    <template v-else>
      <section class="flex flex-col gap-3" aria-labelledby="this-week-heading">
        <div class="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h2 id="this-week-heading" class="kicker">This week so far</h2>
          <p v-if="thisWeek.length > 0" class="text-muted-foreground text-[13px] leading-[18px]">{{ countsText(countsOf(thisWeek), false) }}</p>
        </div>
        <template v-if="thisWeek.length > 0">
          <ul class="flex flex-col gap-3">
            <li v-for="e in thisWeek.slice(0, thisWeekRows)" :key="e.id"><EntryCard :review="e" variant="row" /></li>
          </ul>
          <RouterLink :to="`/weeks/${clock.current.monday}`" class="text-primary self-start text-[15px] font-semibold underline-offset-4 hover:underline">
            Open this week
          </RouterLink>
        </template>
        <div v-else class="border-input flex flex-col items-start gap-2 rounded-xl border border-dashed p-5">
          <p class="font-semibold">Nothing yet this week</p>
          <p class="text-muted-foreground text-sm">The first visit, cook, or tasting shows here.</p>
          <Button v-if="currentUser" as-child class="mt-1"><RouterLink to="/reviews/new">Add review</RouterLink></Button>
        </div>
      </section>

      <section v-if="digest" class="border-foreground flex flex-col gap-5 border-t-4 border-double pt-5" aria-labelledby="digest-heading">
        <div class="flex flex-col gap-1">
          <h2 id="digest-heading" class="font-serif text-[30px] leading-9 font-semibold md:text-[38px] md:leading-[44px]">{{ digestHeading }}</h2>
          <p class="text-muted-foreground text-[15px] leading-[22px]">{{ digestLine }}</p>
        </div>
        <DigestSections :digest="digest" />
        <div class="flex flex-wrap gap-2.5">
          <Button as-child><RouterLink :to="`/weeks/${digest.week.monday}`">Read the digest</RouterLink></Button>
          <Button variant="outline" as-child><RouterLink to="/weeks">All weeks</RouterLink></Button>
        </div>
      </section>

      <MemoryList v-if="data.memories.length > 0" :years="data.memories" headings="years" />
    </template>
  </main>
</template>
