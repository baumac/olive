<script setup lang="ts">
import { CircleAlertIcon } from 'lucide-vue-next'
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import DigestSections from '@/components/app/DigestSections.vue'
import EntryCard from '@/components/app/EntryCard.vue'
import ErrorPage from '@/components/app/ErrorPage.vue'
import KindSwitch from '@/components/app/KindSwitch.vue'
import MemoryList from '@/components/app/MemoryList.vue'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { LoadMore } from '@/components/ui/load-more'
import { Skeleton } from '@/components/ui/skeleton'
import { type Clock, loadWeekPage, useDigest } from '@/composables/useDigest'
import { useKindQuery } from '@/composables/useKindQuery'
import { usePageTitle } from '@/composables/usePageTitle'
import { formatCount } from '@/lib/format'
import { kindOf } from '@/lib/reviewKinds'
import { type Day, countsOf, countsText, kindCountsText, parseWeekDay, weekOf, weekTitle } from '@/lib/weeks'

// WeekPage is the digest of one week with every entry. See decision 00013.
const props = defineProps<{ date: string }>()

const route = useRoute()
const router = useRouter()

// target is the Monday of the week of the date, or null for a date that
// is not valid.
function target(clock: Clock): Day | null {
  const day = parseWeekDay(props.date)
  return day === null ? null : weekOf(day, clock.zone).monday
}

const page = useDigest(
  async (clock) => {
    const monday = target(clock)
    if (monday === null || monday !== props.date || monday > clock.current.monday) {
      return null
    }
    return loadWeekPage(weekOf(monday, clock.zone), clock)
  },
  () => props.date,
)
const clock = page.clock
const data = page.data

const monday = computed(() => target(clock.value))
const notFound = computed(() => monday.value === null || monday.value > clock.value.current.monday)
const inProgress = computed(() => monday.value === clock.value.current.monday)

// Another day of a week opens its Monday.
watch(
  monday,
  (m) => {
    if (m !== null && m !== props.date && !notFound.value) {
      void router.replace({ path: `/weeks/${m}`, query: route.query })
    }
  },
  { immediate: true },
)

usePageTitle(() => (monday.value && !notFound.value ? weekTitle(monday.value) : ''))

const entries = computed(() => (data.value?.week.monday === monday.value ? data.value.entries : []))
const counts = computed(() => countsOf(entries.value, data.value?.newSubjects.length ?? 0))

const kind = useKindQuery()
// entriesPerLoad is the number of entries that each "Load more entries"
// adds. The entries are already loaded.
const entriesPerLoad = 20
const shown = ref(entriesPerLoad)
watch([kind, () => props.date], () => (shown.value = entriesPerLoad))
const filtered = computed(() => (kind.value === 'all' ? entries.value : entries.value.filter((e) => kindOf(e) === kind.value)))

// linkTitle leaves out the year of a week in the year of the page.
function linkTitle(other: Day): string {
  return weekTitle(other, other.slice(0, 4) !== monday.value?.slice(0, 4))
}

const ready = computed(() => !page.loading.value && data.value !== null && data.value.week.monday === monday.value)
const status = computed(() => (ready.value ? formatCount(entries.value.length, 'entry', 'entries') : 'Loading entries'))
</script>

<template>
  <ErrorPage v-if="notFound" :status="404" />
  <main v-else id="main" class="mx-auto flex max-w-3xl flex-col gap-6 px-4 py-6 sm:px-6 md:py-10">
    <header class="flex flex-col gap-1.5">
      <h1 class="font-serif text-[34px] leading-10 font-semibold tracking-[-0.01em] md:text-[46px] md:leading-[50px]">
        {{ monday ? weekTitle(monday) : '' }}
      </h1>
      <p v-if="inProgress" class="bg-accent text-accent-foreground self-start rounded-full px-2.5 py-0.5 text-xs font-semibold">In progress</p>
      <template v-if="ready">
        <p v-if="countsText(counts)" class="text-[17px] leading-6">{{ countsText(counts) }}</p>
        <p v-if="kindCountsText(counts)" class="text-muted-foreground text-[15px] leading-[22px]">{{ kindCountsText(counts) }}</p>
      </template>
    </header>
    <p role="status" class="sr-only">{{ status }}</p>

    <Alert v-if="page.failed.value" variant="destructive">
      <CircleAlertIcon aria-hidden="true" />
      <AlertTitle>The week did not load</AlertTitle>
      <AlertDescription class="flex flex-wrap items-center gap-3">
        Check your connection and try again.
        <Button variant="outline" size="sm" @click="page.reload">Try again</Button>
      </AlertDescription>
    </Alert>
    <div v-else-if="!ready" aria-busy="true" aria-label="Loading entries" class="flex flex-col gap-5">
      <Skeleton class="h-72 rounded-2xl" />
      <Skeleton class="h-40 rounded-2xl" />
    </div>
    <template v-else-if="data">
      <div v-if="entries.length === 0" class="border-input flex flex-col gap-1 rounded-xl border border-dashed p-5">
        <p class="font-serif text-[21px] leading-[26px] font-semibold">A quiet week</p>
        <p class="text-muted-foreground text-sm">Nobody wrote an entry in this week.</p>
      </div>
      <DigestSections :digest="data" />
      <MemoryList v-if="data.memories.length > 0" :years="data.memories" headings="dates" />

      <section v-if="entries.length > 0" class="flex flex-col gap-4" aria-labelledby="every-entry-heading">
        <h2 id="every-entry-heading" class="font-serif text-[26px] leading-8 font-semibold">Every entry</h2>
        <KindSwitch :kind="kind" label="Show" :labels="{ all: 'All', restaurant: 'Ate out', recipe: 'Cooked', pantryItem: 'Tasted' }" />
        <ul v-if="filtered.length > 0" class="flex flex-col gap-3">
          <li v-for="e in filtered.slice(0, shown)" :key="e.id"><EntryCard :review="e" variant="row" /></li>
        </ul>
        <p v-else class="text-muted-foreground text-sm">No entries of this kind in this week.</p>
        <LoadMore
          :cursor="filtered.length > shown ? 'more' : null"
          :loading="false"
          label="Load more entries"
          @load="shown += entriesPerLoad"
        />
      </section>

      <nav aria-label="Weeks" class="flex flex-wrap gap-2.5 border-t pt-5">
        <Button v-if="data.earlier" variant="outline" as-child>
          <RouterLink :to="`/weeks/${data.earlier.monday}`">{{ linkTitle(data.earlier.monday) }}</RouterLink>
        </Button>
        <Button v-if="data.later" variant="outline" as-child>
          <RouterLink :to="`/weeks/${data.later.monday}`">{{ linkTitle(data.later.monday) }}</RouterLink>
        </Button>
        <Button variant="outline" as-child><RouterLink to="/weeks">All weeks</RouterLink></Button>
      </nav>
    </template>
  </main>
</template>
