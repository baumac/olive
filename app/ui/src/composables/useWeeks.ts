import type { Ref } from 'vue'
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { archiveSources, loadArchivePages } from '@/composables/useDigest'
import { apiFailure } from '@/lib/api'
import { takeMerged } from '@/lib/entries'
import type { AnyReview } from '@/lib/reviewKinds'
import { type WeekSummary, browserZone, groupByWeek, weekOfInstant } from '@/lib/weeks'

// weeksPerLoad is the number of complete weeks that one load adds.
export const weeksPerLoad = 10

export interface Weeks {
  zone: Ref<string>
  // current is the Monday of the current week.
  current: Ref<string>
  weeks: Ref<WeekSummary[]>
  hasMore: Ref<boolean>
  loading: Ref<boolean>
  loadingMore: Ref<boolean>
  failed: Ref<{ status: number | null } | null>
  moreFailed: Ref<boolean>
  reload: () => Promise<void>
  loadMore: () => Promise<void>
}

// useWeeks lists the weeks with entries, the newest first. It merges the
// reviews of all kinds by the time they were written. A week shows only
// when the merge has passed its start. A new zone or current week on a
// visible tab loads it again. See decision 00013.
export function useWeeks(): Weeks {
  const zone = ref(browserZone())
  const current = ref(weekOfInstant(new Date(), zone.value).monday)
  const weeks = ref<WeekSummary[]>([])
  const hasMore = ref(false)
  const loading = ref(true)
  const loadingMore = ref(false)
  const failed = ref<{ status: number | null } | null>(null)
  const moreFailed = ref(false)
  let sources = archiveSources()
  let merged: AnyReview[] = []
  let generation = 0

  function exhausted() {
    return sources.every((s) => s.started && s.buffer.length === 0 && s.cursor === null)
  }

  function complete(): WeekSummary[] {
    const groups = groupByWeek(merged, zone.value)
    return exhausted() ? groups : groups.slice(0, -1)
  }

  async function fill(g: number, target: number) {
    for (;;) {
      await loadArchivePages(sources)
      if (g !== generation) {
        return
      }
      merged.push(...takeMerged(sources, 'created'))
      const done = complete()
      if (done.length >= target || exhausted()) {
        weeks.value = done.slice(0, target)
        hasMore.value = done.length > target || !exhausted()
        return
      }
    }
  }

  async function reload() {
    const g = ++generation
    zone.value = browserZone()
    current.value = weekOfInstant(new Date(), zone.value).monday
    sources = archiveSources()
    merged = []
    loading.value = true
    loadingMore.value = false
    failed.value = null
    moreFailed.value = false
    try {
      await fill(g, weeksPerLoad)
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

  async function loadMore() {
    const g = generation
    loadingMore.value = true
    moreFailed.value = false
    try {
      await fill(g, weeks.value.length + weeksPerLoad)
    } catch {
      if (g === generation) {
        moreFailed.value = true
      }
    } finally {
      if (g === generation) {
        loadingMore.value = false
      }
    }
  }

  function onVisible() {
    if (document.visibilityState !== 'visible') {
      return
    }
    const z = browserZone()
    if (z !== zone.value || weekOfInstant(new Date(), z).monday !== current.value) {
      void reload()
    }
  }
  onMounted(() => document.addEventListener('visibilitychange', onVisible))
  onBeforeUnmount(() => document.removeEventListener('visibilitychange', onVisible))

  return { zone, current, weeks, hasMore, loading, loadingMore, failed, moreFailed, reload, loadMore }
}
