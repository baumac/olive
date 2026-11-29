import type { DateRange, TimestampRange } from '@reviews/sdk'
import type { Ref } from 'vue'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { apiFailure, loadAll, pantryApi, recipesApi, restaurantsApi } from '@/lib/api'
import { compareEntries } from '@/lib/entries'
import { parseTimestamp } from '@/lib/format'
import type { AnyReview, Page, ParentSummary, ReviewKind } from '@/lib/reviewKinds'
import { reviewKinds } from '@/lib/reviewKinds'
import {
  type Day,
  type MemoryYear,
  type NewSubject,
  type Week,
  browserZone,
  createdRange,
  dayOf,
  isInWeek,
  memoriesOf,
  memoryRange,
  memoryYearsBack,
  newestSubjectsFirst,
  previousWeek,
  weekOf,
  weekOfInstant,
} from '@/lib/weeks'

// The requests of the digests. See decision 00013.

interface ReviewQuery {
  limit?: number
  cursor?: string
  sort?: string
  created?: TimestampRange
  date?: DateRange
}

const reviewLists: Record<ReviewKind, (q: ReviewQuery) => Promise<Page<AnyReview>>> = {
  restaurant: (q) => restaurantsApi.listAllRestaurantReviews(q),
  recipe: (q) => recipesApi.listAllRecipeReviews(q),
  pantryItem: (q) => pantryApi.listAllPantryItemReviews(q),
}

const subjectLists: Record<ReviewKind, (q: ReviewQuery) => Promise<Page<ParentSummary>>> = {
  restaurant: (q) => restaurantsApi.listRestaurants(q),
  recipe: (q) => recipesApi.listRecipes(q),
  pantryItem: (q) => pantryApi.listPantryItems(q),
}

export const newestWrittenFirst = compareEntries('created')

// loadReviews gets all reviews of each kind that match the query. They are
// the newest written first.
async function loadReviews(q: ReviewQuery): Promise<AnyReview[]> {
  const lists = await Promise.all(
    reviewKinds.map((k) => loadAll((limit, cursor) => reviewLists[k]({ ...q, limit, cursor, sort: '-created' }))),
  )
  return lists.flat().sort(newestWrittenFirst)
}

async function loadNewSubjects(week: Week): Promise<NewSubject[]> {
  const created = createdRange(week)
  const lists = await Promise.all(
    reviewKinds.map(async (kind) => {
      const items = await loadAll((limit, cursor) => subjectLists[kind]({ created, limit, cursor, sort: '-created' }))
      return items.map((subject) => ({ kind, subject }))
    }),
  )
  return newestSubjectsFirst(lists.flat())
}

// firstOfEach gets one review of each kind. It keeps the first in the
// order of compare.
async function firstOfEach(q: ReviewQuery, compare: (a: AnyReview, b: AnyReview) => number): Promise<AnyReview | null> {
  const pages = await Promise.all(reviewKinds.map((k) => reviewLists[k]({ ...q, limit: 1 })))
  return (
    pages
      .flatMap((p) => p.items)
      .sort(compare)
      .at(0) ?? null
  )
}

// nearestEarlierWeek gives the week of the newest entry written before the
// week.
async function nearestEarlierWeek(week: Week, zone: string): Promise<Week | null> {
  const entry = await firstOfEach({ created: { lt: week.start.toISOString() }, sort: '-created' }, newestWrittenFirst)
  return entry ? weekOfInstant(parseTimestamp(entry.created), zone) : null
}

async function nearestLaterWeek(week: Week, zone: string): Promise<Week | null> {
  const entry = await firstOfEach({ created: { gte: week.end.toISOString() }, sort: 'created' }, (a, b) => newestWrittenFirst(b, a))
  return entry ? weekOfInstant(parseTimestamp(entry.created), zone) : null
}

// oldest keeps the date of the oldest entry until the next load of the app.
// undefined means not loaded yet. null means no entry.
let oldest: Promise<Day | null> | undefined

async function oldestDay(): Promise<Day | null> {
  if (oldest === undefined) {
    oldest = firstOfEach({ sort: 'date' }, (a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)).then((e) => e?.date ?? null)
    // A failed load tries again next time.
    oldest.catch(() => {
      oldest = undefined
    })
  }
  return oldest
}

// noteReviewDate keeps the date of a saved review when it is older than
// the oldest entry.
export function noteReviewDate(date: Day) {
  if (oldest === undefined) {
    return
  }
  const before = oldest
  oldest = before.then((d) => (d === null || date < d ? date : d)).catch(() => date)
}

async function loadMemories(week: Week, today: Day | null): Promise<MemoryYear[]> {
  const years = memoryYearsBack(week, await oldestDay())
  const lists = await Promise.all(years.map((n) => loadReviews({ date: memoryRange(week, n) })))
  return memoriesOf(week, new Map(years.map((n, i) => [n, lists[i]!])), today)
}

export interface WeekDigest {
  week: Week
  // entries are the entries written in the week, the newest first.
  entries: AnyReview[]
  newSubjects: NewSubject[]
}

async function loadDigest(week: Week, entries?: AnyReview[]): Promise<WeekDigest> {
  const [loaded, newSubjects] = await Promise.all([entries ?? loadReviews({ created: createdRange(week) }), loadNewSubjects(week)])
  return { week, entries: loaded, newSubjects }
}

export interface Clock {
  zone: string
  now: Date
  current: Week
  today: Day
}

function readClock(): Clock {
  const zone = browserZone()
  const now = new Date()
  return { zone, now, current: weekOf(dayOf(now, zone), zone), today: dayOf(now, zone) }
}

export interface Home {
  // hasEntries is false when the app has no entry at all.
  hasEntries: boolean
  thisWeek: AnyReview[]
  // digest is the last finished week with entries.
  digest: WeekDigest | null
  memories: MemoryYear[]
}

export async function loadHome(clock: Clock): Promise<Home> {
  const lastWeek = previousWeek(clock.current, clock.zone)
  const [recent, oldestEntry, memories] = await Promise.all([
    loadReviews({ created: { gte: lastWeek.start.toISOString() } }),
    oldestDay(),
    loadMemories(clock.current, clock.today),
  ])
  const thisWeek = recent.filter((e) => isInWeek(e, clock.current))
  const lastWeekEntries = recent.filter((e) => isInWeek(e, lastWeek))
  let digest: WeekDigest | null
  if (lastWeekEntries.length > 0) {
    digest = await loadDigest(lastWeek, lastWeekEntries)
  } else {
    const older = await nearestEarlierWeek(lastWeek, clock.zone)
    digest = older ? await loadDigest(older) : null
  }
  return { hasEntries: oldestEntry !== null || recent.length > 0, thisWeek, digest, memories }
}

export interface WeekPageData extends WeekDigest {
  earlier: Week | null
  // later is null for the current week.
  later: Week | null
  memories: MemoryYear[]
}

export async function loadWeekPage(week: Week, clock: Clock): Promise<WeekPageData> {
  const inProgress = week.monday === clock.current.monday
  const [digest, earlier, later, memories] = await Promise.all([
    loadDigest(week),
    nearestEarlierWeek(week, clock.zone),
    inProgress ? Promise.resolve(null) : nearestLaterWeek(week, clock.zone),
    loadMemories(week, inProgress ? clock.today : null),
  ])
  return { ...digest, earlier, later, memories }
}

export interface Digest<T> {
  clock: Ref<Clock>
  data: Ref<T | null>
  loading: Ref<boolean>
  // failed is the status of a failed load. null means a network error.
  failed: Ref<{ status: number | null } | null>
  reload: () => Promise<void>
}

// useDigest loads the data of a page of weeks. A new zone or current week
// on a visible tab loads it again. key gives the other inputs of the load.
export function useDigest<T>(load: (clock: Clock) => Promise<T>, key: () => unknown = () => null): Digest<T> {
  const clock = ref(readClock()) as Ref<Clock>
  const data = ref<T | null>(null) as Ref<T | null>
  const loading = ref(true)
  const failed = ref<{ status: number | null } | null>(null)
  let generation = 0

  async function reload() {
    const g = ++generation
    clock.value = readClock()
    loading.value = true
    failed.value = null
    try {
      const result = await load(clock.value)
      if (g === generation) {
        data.value = result
      }
    } catch (error) {
      if (g === generation) {
        failed.value = { status: (await apiFailure(error)).status }
      }
    } finally {
      if (g === generation) {
        loading.value = false
      }
    }
  }

  const weekKey = computed(() => `${clock.value.zone} ${clock.value.current.monday}`)
  function onVisible() {
    if (document.visibilityState !== 'visible') {
      return
    }
    const next = readClock()
    if (`${next.zone} ${next.current.monday}` !== weekKey.value) {
      void reload()
    } else {
      clock.value = next
    }
  }
  onMounted(() => document.addEventListener('visibilitychange', onVisible))
  onBeforeUnmount(() => document.removeEventListener('visibilitychange', onVisible))
  watch(key, () => void reload(), { immediate: true })

  return { clock, data, loading, failed, reload }
}

// The archive.

export interface ArchiveSource {
  kind: ReviewKind
  buffer: AnyReview[]
  cursor: string | null
  started: boolean
}

export function archiveSources(): ArchiveSource[] {
  return reviewKinds.map((kind) => ({ kind, buffer: [], cursor: null, started: false }))
}

// loadArchivePages gets the next page of each source that needs one.
export async function loadArchivePages(sources: ArchiveSource[]): Promise<void> {
  await Promise.all(
    sources.map(async (s) => {
      if (s.buffer.length > 0 || (s.started && s.cursor === null)) {
        return
      }
      const page = await reviewLists[s.kind]({ limit: 100, cursor: s.cursor ?? undefined, sort: '-created' })
      s.buffer.push(...page.items)
      s.cursor = page.nextCursor
      s.started = true
    }),
  )
}
