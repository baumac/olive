import type { Photo } from '@olive/sdk'
import { compareEntries } from './entries'
import { formatCount, parseTimestamp } from './format'
import { type AnyReview, type ParentSummary, type ReviewKind, kindOf, kinds, mainScoreOf, parentIdOf, parentNameOf, reviewKinds } from './reviewKinds'

// The weeks, the digest rules, and their texts. See decision 00013.

// A day is a date in the form 2026-11-16 without a time or a zone.
export type Day = string

export interface Week {
  // monday identifies the week.
  monday: Day
  // start is the first instant of the week. end is the start of the next
  // week.
  start: Date
  end: Date
}

const hourMs = 60 * 60 * 1000
const dayMs = 24 * hourMs
const firstDay = '1900-01-01'
const dayPattern = /^(\d{4})-(\d{2})-(\d{2})$/

// browserZone is the zone of the weeks of the reader.
export function browserZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone
}

const formats = new Map<string, Intl.DateTimeFormat>()

function formatIn(zone: string): Intl.DateTimeFormat {
  let f = formats.get(zone)
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone: zone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    })
    formats.set(zone, f)
  }
  return f
}

// localMs gives the clock time of an instant in a zone. The value is the
// milliseconds of a UTC date with that clock time.
function localMs(instant: number, zone: string): number {
  const parts: Record<string, number> = {}
  for (const p of formatIn(zone).formatToParts(new Date(instant))) {
    if (p.type !== 'literal') {
      parts[p.type] = Number(p.value)
    }
  }
  const whole = Math.floor(instant / 1000) * 1000
  return Date.UTC(parts.year!, parts.month! - 1, parts.day!, parts.hour!, parts.minute!, parts.second!) + (instant - whole)
}

function utcDay(day: Day): number {
  const m = dayPattern.exec(day)!
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
}

function dayOfUtc(ms: number): Day {
  return new Date(ms).toISOString().slice(0, 10)
}

// isDay is true for a date that exists in the form 2026-11-16.
export function isDay(value: string): boolean {
  return dayPattern.test(value) && dayOfUtc(utcDay(value)) === value
}

export function addDays(day: Day, n: number): Day {
  return dayOfUtc(utcDay(day) + n * dayMs)
}

export function dayOf(instant: Date, zone: string): Day {
  return dayOfUtc(Math.floor(localMs(instant.getTime(), zone) / dayMs) * dayMs)
}

// startOfDay gives the first instant with a clock time of 00:00 or later on
// the day. This covers a midnight that happens two times or not at all.
// webui has the same rule.
export function startOfDay(day: Day, zone: string): Date {
  const midnight = utcDay(day)
  const offsets = new Set<number>()
  for (let t = midnight - 15 * hourMs; t <= midnight + 15 * hourMs; t += hourMs / 2) {
    offsets.add(localMs(t, zone) - t)
  }
  let first: number | null = null
  for (const offset of offsets) {
    const t = midnight - offset
    if (localMs(t, zone) === midnight && (first === null || t < first)) {
      first = t
    }
  }
  if (first !== null) {
    return new Date(first)
  }
  // The clocks jump over midnight. The jump is the first instant with a
  // clock time after midnight.
  let lo = midnight - 15 * hourMs
  let hi = midnight + 15 * hourMs
  while (hi - lo > 1) {
    const mid = Math.floor((lo + hi) / 2)
    if (localMs(mid, zone) >= midnight) {
      hi = mid
    } else {
      lo = mid
    }
  }
  return new Date(hi)
}

const weekCache = new Map<string, Week>()

export function weekOf(day: Day, zone: string): Week {
  const date = new Date(utcDay(day))
  const monday = addDays(day, -((date.getUTCDay() + 6) % 7))
  const key = `${zone} ${monday}`
  let week = weekCache.get(key)
  if (!week) {
    week = { monday, start: startOfDay(monday, zone), end: startOfDay(addDays(monday, 7), zone) }
    weekCache.set(key, week)
  }
  return week
}

// weekOfInstant gives the week of the time that an entry was written.
export function weekOfInstant(instant: Date, zone: string): Week {
  return weekOf(dayOf(instant, zone), zone)
}

export function previousWeek(week: Week, zone: string): Week {
  return weekOf(addDays(week.monday, -7), zone)
}

// parseWeekDay reads the date of a week URL. A date that does not exist or
// is before 1900 gives null.
export function parseWeekDay(value: string): Day | null {
  return isDay(value) && value >= firstDay ? value : null
}

// createdRange is the created filter of the review lists of a week.
export function createdRange(week: Week): { gte: string; lt: string } {
  return { gte: week.start.toISOString(), lt: week.end.toISOString() }
}

export function isInWeek(entry: { created: string }, week: Week): boolean {
  const t = parseTimestamp(entry.created).getTime()
  return t >= week.start.getTime() && t < week.end.getTime()
}

// The texts of the weeks.

function utcFormat(options: Intl.DateTimeFormatOptions) {
  return new Intl.DateTimeFormat('en-GB', { ...options, timeZone: 'UTC' })
}

const dayMonthYear = utcFormat({ day: 'numeric', month: 'long', year: 'numeric' })
const dayMonth = utcFormat({ day: 'numeric', month: 'long' })
const weekdayDayMonth = utcFormat({ weekday: 'long', day: 'numeric', month: 'long' })
const monthName = utcFormat({ month: 'long' })

// rangeText gives "16–22 November" or "28 December – 3 January". It does
// not use formatRange. Its spaces differ between the versions of ICU.
function rangeText(from: Day, to: Day, withYear: boolean): string {
  const [a, b] = [new Date(utcDay(from)), new Date(utcDay(to))]
  const [ma, mb] = [monthName.format(a), monthName.format(b)]
  if (withYear && a.getUTCFullYear() !== b.getUTCFullYear()) {
    return `${a.getUTCDate()} ${ma} ${a.getUTCFullYear()} – ${b.getUTCDate()} ${mb} ${b.getUTCFullYear()}`
  }
  const year = withYear ? ` ${b.getUTCFullYear()}` : ''
  if (ma === mb) {
    return `${a.getUTCDate()}–${b.getUTCDate()} ${mb}${year}`
  }
  return `${a.getUTCDate()} ${ma} – ${b.getUTCDate()} ${mb}${year}`
}

// weekTitle gives "Week of 16 November 2026". withYear false leaves out the
// year.
export function weekTitle(monday: Day, withYear = true): string {
  return `Week of ${(withYear ? dayMonthYear : dayMonth).format(utcDay(monday))}`
}

// weekRange gives "16–22 November", or "16–22 November 2025" with the year.
export function weekRange(monday: Day, withYear = false): string {
  return rangeText(monday, addDays(monday, 6), withYear)
}

// todayText gives "Saturday 28 November" for the header of the home.
export function todayText(today: Day): string {
  return weekdayDayMonth.format(utcDay(today))
}

// The rules of a digest.

function subjectKey(e: AnyReview): string {
  return `${kindOf(e)}:${parentIdOf(e)}`
}

const newestFirst = compareEntries('created')

// byMainScore puts the higher main score first. A tie goes to the newest
// created, then to the higher ID.
function byMainScore(a: AnyReview, b: AnyReview): number {
  return mainScoreOf(b).value - mainScoreOf(a).value || newestFirst(a, b)
}

function average(values: number[]): number {
  return values.reduce((sum, v) => sum + v, 0) / values.length
}

export interface Lead {
  kind: ReviewKind
  subjectId: string
  subject: string
  // entries are the entries of the lead, the newest first.
  entries: AnyReview[]
  // reviewers are the names of the reviewers, the newest entry first.
  reviewers: string[]
  shared: boolean
  // score is the average main score of the entries.
  score: number
  photo: Photo | null
  headline: string
}

const verbs: Record<ReviewKind, string> = { restaurant: 'went to', recipe: 'cooked', pantryItem: 'tasted' }

function joinNames(names: string[]): string {
  if (names.length <= 2) {
    return names.join(' and ')
  }
  return `${names.slice(0, -1).join(', ')}, and ${names[names.length - 1]}`
}

function makeLead(entries: AnyReview[]): Lead {
  const sorted = [...entries].sort(newestFirst)
  const first = sorted[0]!
  const kind = kindOf(first)
  const reviewerIds: string[] = []
  const reviewers: string[] = []
  for (const e of sorted) {
    if (!reviewerIds.includes(e.creator.id)) {
      reviewerIds.push(e.creator.id)
      reviewers.push(e.creator.name)
    }
  }
  const shared = reviewers.length >= 2
  const subject = parentNameOf(first)
  const verb = verbs[kind]
  const headline = shared
    ? `${joinNames(reviewers)} ${reviewers.length === 2 ? 'both' : 'all'} ${verb} ${subject}`
    : `${reviewers[0]} ${verb} ${subject}`
  return {
    kind,
    subjectId: parentIdOf(first),
    subject,
    entries: sorted,
    reviewers,
    shared,
    score: average(sorted.map((e) => mainScoreOf(e).value)),
    photo: sorted.find((e) => e.photos.length > 0)?.photos[0] ?? null,
    headline,
  }
}

// leadOf gives the first story of a week, or null for a week without
// entries.
export function leadOf(entries: AnyReview[]): Lead | null {
  if (entries.length === 0) {
    return null
  }
  const groups = new Map<string, AnyReview[]>()
  for (const e of entries) {
    const key = subjectKey(e)
    groups.set(key, [...(groups.get(key) ?? []), e])
  }
  let best: { entries: AnyReview[]; reviewers: number; score: number; newest: AnyReview } | null = null
  for (const group of groups.values()) {
    const reviewers = new Set(group.map((e) => e.creator.id)).size
    if (reviewers < 2) {
      continue
    }
    const candidate = {
      entries: group,
      reviewers,
      score: average(group.map((e) => mainScoreOf(e).value)),
      newest: [...group].sort(newestFirst)[0]!,
    }
    const order = best
      ? candidate.reviewers - best.reviewers ||
        candidate.score - best.score ||
        newestFirst(best.newest, candidate.newest)
      : 1
    if (order > 0) {
      best = candidate
    }
  }
  if (best) {
    return makeLead(best.entries)
  }
  const withPhotos = entries.filter((e) => e.photos.length > 0)
  const pool = withPhotos.length > 0 ? withPhotos : entries
  return makeLead([[...pool].sort(byMainScore)[0]!])
}

export interface TopScore {
  kind: ReviewKind
  entry: AnyReview
}

// topScoresOf gives the best entry of each kind that is not in the lead.
export function topScoresOf(entries: AnyReview[], lead: Lead | null): TopScore[] {
  const inLead = new Set(lead?.entries.map((e) => e.id) ?? [])
  const out: TopScore[] = []
  for (const kind of reviewKinds) {
    const best = entries.filter((e) => kindOf(e) === kind && !inLead.has(e.id)).sort(byMainScore)[0]
    if (best) {
      out.push({ kind, entry: best })
    }
  }
  return out
}

export interface NewSubject {
  kind: ReviewKind
  subject: ParentSummary
}

// newestSubjectsFirst orders "New on the table". A tie goes to the higher
// ID, like the entries.
export function newestSubjectsFirst(subjects: NewSubject[]): NewSubject[] {
  return [...subjects].sort((a, b) => {
    const d = parseTimestamp(b.subject.created).getTime() - parseTimestamp(a.subject.created).getTime()
    return d || (a.subject.id < b.subject.id ? 1 : a.subject.id > b.subject.id ? -1 : 0)
  })
}

export interface WeekCounts {
  entries: number
  people: number
  newSubjects: number
  byKind: Record<ReviewKind, number>
}

export function countsOf(entries: AnyReview[], newSubjects = 0): WeekCounts {
  const byKind: Record<ReviewKind, number> = { restaurant: 0, recipe: 0, pantryItem: 0 }
  for (const e of entries) {
    byKind[kindOf(e)]++
  }
  return { entries: entries.length, people: new Set(entries.map((e) => e.creator.id)).size, newSubjects, byKind }
}

// countsText gives "14 entries from 6 people · 3 new on the table". It
// leaves out a count of zero.
export function countsText(c: WeekCounts, withNew = true): string {
  const parts: string[] = []
  if (c.entries > 0) {
    parts.push(`${formatCount(c.entries, 'entry', 'entries')} from ${formatCount(c.people, 'person', 'people')}`)
  }
  if (withNew && c.newSubjects > 0) {
    parts.push(`${c.newSubjects} new on the table`)
  }
  return parts.join(' · ')
}

// kindCountsText gives "6 visits · 5 cooks · 3 tastings".
export function kindCountsText(c: WeekCounts): string {
  return reviewKinds
    .filter((k) => c.byKind[k] > 0)
    .map((k) => formatCount(c.byKind[k], kinds[k].occasion))
    .join(' · ')
}

// countOfLead gives "2 visits" for the kicker of a shared lead.
export function countOfLead(lead: Lead): string {
  return formatCount(lead.entries.length, kinds[lead.kind].occasion)
}

// The memories.

// shiftYears moves a day by whole years. 29 February goes to 28 February
// in a year without it.
export function shiftYears(day: Day, years: number): Day {
  const m = dayPattern.exec(day)!
  const year = Number(m[1]) + years
  const shifted = `${String(year).padStart(4, '0')}-${m[2]}-${m[3]}`
  return isDay(shifted) ? shifted : `${String(year).padStart(4, '0')}-${m[2]}-28`
}

// maxMemoryYears is how far the memories look back. Each year costs three
// requests.
export const maxMemoryYears = 5
// memoryYears is the number of years with memories. Each year has at most
// memoriesPerYear entries.
export const memoryYears = 3
export const memoriesPerYear = 2

// memoryRange gives the dates of the week in an earlier year.
export function memoryRange(week: Week, yearsBack: number): { gte: Day; lte: Day } {
  return { gte: shiftYears(week.monday, -yearsBack), lte: shiftYears(addDays(week.monday, 6), -yearsBack) }
}

// memoryYearsBack lists the earlier years to load, the nearest first. The
// oldest entry stops the list. A null oldest has no years.
export function memoryYearsBack(week: Week, oldest: Day | null): number[] {
  const out: number[] = []
  for (let n = 1; n <= maxMemoryYears && oldest !== null; n++) {
    if (memoryRange(week, n).lte < oldest) {
      break
    }
    out.push(n)
  }
  return out
}

export interface Memory {
  entry: AnyReview
  onThisDay: boolean
}

export interface MemoryYear {
  yearsBack: number
  range: { gte: Day; lte: Day }
  memories: Memory[]
}

// pickMemories ranks the entries of the week in one earlier year. With a
// today, an entry of the same month and day goes first. Then an entry with
// photos, then the order of byMainScore.
export function pickMemories(entries: AnyReview[], yearsBack: number, today: Day | null): Memory[] {
  const thisDay = today === null ? null : shiftYears(today, -yearsBack)
  const rank = (e: AnyReview) => [e.date === thisDay ? 0 : 1, e.photos.length > 0 ? 0 : 1] as const
  return [...entries]
    .sort((a, b) => {
      const [ra, rb] = [rank(a), rank(b)]
      return ra[0] - rb[0] || ra[1] - rb[1] || byMainScore(a, b)
    })
    .slice(0, memoriesPerYear)
    .map((entry) => ({ entry, onThisDay: entry.date === thisDay }))
}

// memoriesOf keeps the nearest memoryYears years with memories. byYear has
// the entries of each year back.
export function memoriesOf(week: Week, byYear: Map<number, AnyReview[]>, today: Day | null): MemoryYear[] {
  const out: MemoryYear[] = []
  for (const yearsBack of [...byYear.keys()].sort((a, b) => a - b)) {
    const memories = pickMemories(byYear.get(yearsBack)!, yearsBack, today)
    if (memories.length > 0 && out.length < memoryYears) {
      out.push({ yearsBack, range: memoryRange(week, yearsBack), memories })
    }
  }
  return out
}

// memoryHeading gives "A year ago this week" or "3 years ago this week".
export function memoryHeading(yearsBack: number): string {
  return yearsBack === 1 ? 'A year ago this week' : `${yearsBack} years ago this week`
}

// memoryRangeText gives "16–22 November 2025" for a digest page.
export function memoryRangeText(range: { gte: Day; lte: Day }): string {
  return rangeText(range.gte, range.lte, true)
}

// The archive.

export interface WeekSummary {
  week: Week
  entries: AnyReview[]
}

// groupByWeek groups entries of the newest created first by the week of
// their created. The weeks keep the order of the entries.
export function groupByWeek(entries: AnyReview[], zone: string): WeekSummary[] {
  const out: WeekSummary[] = []
  for (const e of entries) {
    const week = weekOfInstant(parseTimestamp(e.created), zone)
    const last = out[out.length - 1]
    if (last?.week.monday === week.monday) {
      last.entries.push(e)
    } else {
      out.push({ week, entries: [e] })
    }
  }
  return out
}
