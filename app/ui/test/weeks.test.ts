import type { PantryItemReview, Photo, RecipeReview, RestaurantReview } from '@reviews/sdk'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { formatScore } from '@/lib/format'
import {
  countOfLead,
  countsOf,
  countsText,
  dayOf,
  groupByWeek,
  isDay,
  kindCountsText,
  leadOf,
  memoriesOf,
  memoryHeading,
  memoryRange,
  memoryRangeText,
  memoryYearsBack,
  newestSubjectsFirst,
  parseWeekDay,
  pickMemories,
  shiftYears,
  startOfDay,
  todayText,
  topScoresOf,
  weekOf,
  weekOfInstant,
  weekRange,
  weekTitle,
} from '@/lib/weeks'
import weekStarts from '../../../specs/api/week-starts.json'

// The tests run in Los Angeles. They give Berlin to the week code. They then
// show that the code uses the given zone.
const zone = 'Europe/Berlin'
beforeAll(() => {
  vi.stubEnv('TZ', 'America/Los_Angeles')
})
afterAll(() => {
  vi.unstubAllEnvs()
})

const photo: Photo = {
  id: 'p1h2o3t4o5i6d7x',
  alt: null,
  width: 640,
  height: 480,
  urls: { full: '/full.jpg', thumb: '/thumb.jpg' },
  created: '2026-11-17T10:00:00.000Z',
} as unknown as Photo

interface Fixture {
  id: string
  subject?: string
  user?: string
  overall?: number
  created?: string
  date?: string
  photos?: boolean
}

const users: Record<string, string> = { ana: 'Ana', priya: 'Priya', marco: 'Marco', jules: 'Jules' }

function base(f: Fixture) {
  const user = f.user ?? 'ana'
  return {
    id: f.id,
    date: f.date ?? '2026-11-17',
    overall: f.overall ?? 7,
    title: `Title ${f.id}`,
    creator: { id: `user${user.padEnd(11, 'x')}`, name: users[user]! },
    photos: f.photos ? [photo] : [],
    created: f.created ?? '2026-11-17T10:00:00.000Z',
    updated: f.created ?? '2026-11-17T10:00:00.000Z',
  }
}

function visit(f: Fixture): RestaurantReview {
  const subject = f.subject ?? 'luigi'
  return { ...base(f), restaurant: subject, restaurantName: subject === 'luigi' ? "Luigi's Trattoria" : subject, space: 7, service: 7, food: 7, price: 7 }
}

function cook(f: Fixture): RecipeReview {
  const subject = f.subject ?? 'shakshuka'
  return { ...base(f), recipe: subject, recipeName: subject === 'shakshuka' ? 'Shakshuka' : subject, taste: 7, ease: 7, instructions: 7, value: 7 }
}

function taste(f: Fixture): PantryItemReview {
  const subject = f.subject ?? 'comte'
  return { ...base(f), pantryItem: subject, pantryItemName: subject === 'comte' ? 'Comté 24 months' : subject, taste: 7, aroma: 7, texture: 7, value: 7 }
}

describe('weeks', () => {
  it('runs in another zone than the zone of the weeks', () => {
    expect(new Date(2026, 0, 1).getTimezoneOffset()).toBe(480)
  })

  it.each(weekStarts.weeks)('gives the week of $date in $zone', (c) => {
    const w = weekOf(c.date, c.zone)
    expect(w.monday).toBe(c.monday)
    expect(w.start.toISOString().replace('.000', '')).toBe(c.start)
    expect(w.end.toISOString().replace('.000', '')).toBe(c.end)
    expect((w.end.getTime() - w.start.getTime()) / 3_600_000).toBe(c.hours)
  })

  it.each(weekStarts.days)('gives the start of $date in $zone', (c) => {
    expect(startOfDay(c.date, c.zone).toISOString().replace('.000', '')).toBe(c.start)
  })

  it('puts an entry of Monday 00:30 in the new week in Berlin and in the old week in New York', () => {
    const written = new Date('2026-11-22T23:30:00.000Z')
    expect(dayOf(written, zone)).toBe('2026-11-23')
    expect(weekOfInstant(written, zone).monday).toBe('2026-11-23')
    expect(weekOfInstant(written, 'America/New_York').monday).toBe('2026-11-16')
  })

  it('reads the dates of the week URLs', () => {
    expect(parseWeekDay('2026-11-18')).toBe('2026-11-18')
    expect(parseWeekDay('1900-01-01')).toBe('1900-01-01')
    for (const bad of ['2026-02-30', 'abc', '1899-12-31', '2026-1-5', '']) {
      expect(parseWeekDay(bad)).toBeNull()
    }
    expect(isDay('2028-02-29')).toBe(true)
    expect(isDay('2027-02-29')).toBe(false)
  })

  it('writes the texts of the weeks', () => {
    expect(weekTitle('2026-11-16')).toBe('Week of 16 November 2026')
    expect(weekTitle('2026-11-16', false)).toBe('Week of 16 November')
    expect(weekRange('2026-11-16')).toBe('16–22 November')
    expect(weekRange('2026-11-16', true)).toBe('16–22 November 2026')
    expect(weekRange('2026-11-30')).toBe('30 November – 6 December')
    expect(weekRange('2026-11-30', true)).toBe('30 November – 6 December 2026')
    expect(weekRange('2026-12-28')).toBe('28 December – 3 January')
    expect(todayText('2026-11-28')).toBe('Saturday 28 November')
  })
})

describe('the lead', () => {
  it('is the shared subject with the most reviewers', () => {
    const entries = [
      visit({ id: 'v1', user: 'priya', overall: 8.6, created: '2026-11-18T10:00:00.000Z', photos: true }),
      visit({ id: 'v2', user: 'marco', overall: 8.2, created: '2026-11-17T10:00:00.000Z' }),
      taste({ id: 't1', overall: 9.5, photos: true }),
    ]
    const lead = leadOf(entries)!
    expect(lead.shared).toBe(true)
    expect(lead.headline).toBe("Priya and Marco both went to Luigi's Trattoria")
    expect(lead.entries.map((e) => e.id)).toEqual(['v1', 'v2'])
    expect(formatScore(lead.overall)).toBe('8.4')
    expect(countOfLead(lead)).toBe('2 visits')
    expect(lead.photo).toBe(photo)
  })

  it('says all for three reviewers', () => {
    const entries = [
      cook({ id: 'c1', user: 'priya', created: '2026-11-19T10:00:00.000Z' }),
      cook({ id: 'c2', user: 'ana', created: '2026-11-18T10:00:00.000Z' }),
      cook({ id: 'c3', user: 'marco', created: '2026-11-17T10:00:00.000Z' }),
      cook({ id: 'c4', user: 'priya', created: '2026-11-16T10:00:00.000Z' }),
    ]
    const lead = leadOf(entries)!
    expect(lead.headline).toBe('Priya, Ana, and Marco all cooked Shakshuka')
    expect(countOfLead(lead)).toBe('4 cooks')
    expect(lead.photo).toBeNull()
  })

  it('does not share a subject of one reviewer with two entries', () => {
    const entries = [visit({ id: 'v1', overall: 6 }), visit({ id: 'v2', overall: 6.5 }), taste({ id: 't1', user: 'marco', overall: 6.2 })]
    const lead = leadOf(entries)!
    expect(lead.shared).toBe(false)
    expect(lead.entries.map((e) => e.id)).toEqual(['v2'])
    expect(lead.headline).toBe("Ana went to Luigi's Trattoria")
  })

  it('breaks a tie of reviewers by the average, then by the newest entry', () => {
    const byAverage = [
      visit({ id: 'v1', user: 'priya', overall: 7 }),
      visit({ id: 'v2', user: 'marco', overall: 7 }),
      cook({ id: 'c1', user: 'priya', overall: 8 }),
      cook({ id: 'c2', user: 'marco', overall: 8 }),
    ]
    expect(leadOf(byAverage)!.kind).toBe('recipe')
    const byNewest = [
      visit({ id: 'v1', user: 'priya', created: '2026-11-19T10:00:00.000Z' }),
      visit({ id: 'v2', user: 'marco' }),
      cook({ id: 'c1', user: 'priya' }),
      cook({ id: 'c2', user: 'marco' }),
    ]
    expect(leadOf(byNewest)!.kind).toBe('restaurant')
  })

  it('is the best entry with photos without a shared subject', () => {
    const entries = [taste({ id: 't1', overall: 9.5 }), visit({ id: 'v1', overall: 7, photos: true }), cook({ id: 'c1', overall: 8, photos: true })]
    const lead = leadOf(entries)!
    expect(lead.entries.map((e) => e.id)).toEqual(['c1'])
    expect(lead.headline).toBe('Ana cooked Shakshuka')
  })

  it('is the best entry without photos in the week', () => {
    const lead = leadOf([taste({ id: 't1', overall: 9 }), visit({ id: 'v1', overall: 7 })])!
    expect(lead.headline).toBe('Ana tasted Comté 24 months')
    expect(lead.overall).toBe(9)
  })

  it('breaks a tie of the overall by the newest created, then by the higher ID', () => {
    const newer = leadOf([visit({ id: 'v1', subject: 'a', overall: 8 }), visit({ id: 'v0', subject: 'b', overall: 8, created: '2026-11-18T10:00:00.000Z' })])!
    expect(newer.entries[0]!.id).toBe('v0')
    const higherId = leadOf([visit({ id: 'v1', subject: 'a', overall: 8 }), visit({ id: 'v2', subject: 'b', overall: 8 })])!
    expect(higherId.entries[0]!.id).toBe('v2')
  })

  it('does not exist for a week without entries', () => {
    expect(leadOf([])).toBeNull()
  })
})

describe('the top scores', () => {
  it('has the best entry of each kind that is not in the lead', () => {
    const entries = [
      visit({ id: 'v1', user: 'priya', overall: 9 }),
      visit({ id: 'v2', user: 'marco', overall: 8 }),
      visit({ id: 'v3', subject: 'casa', overall: 8.8 }),
      visit({ id: 'v4', subject: 'pepe', overall: 8.8, created: '2026-11-18T10:00:00.000Z' }),
      taste({ id: 't1', overall: 8.1 }),
    ]
    const tops = topScoresOf(entries, leadOf(entries))
    expect(tops.map((t) => `${t.kind}:${t.entry.id}`)).toEqual(['restaurant:v4', 'pantryItem:t1'])
  })

  it('breaks a tie by the higher ID', () => {
    const entries = [cook({ id: 'c1', subject: 'a', overall: 8 }), cook({ id: 'c2', subject: 'b', overall: 8 })]
    expect(topScoresOf(entries, null).map((t) => t.entry.id)).toEqual(['c2'])
  })
})

describe('the counts', () => {
  it('counts each person one time and leaves out a count of zero', () => {
    const entries = [visit({ id: 'v1' }), cook({ id: 'c1' }), cook({ id: 'c2', user: 'marco' })]
    const counts = countsOf(entries, 3)
    expect(countsText(counts)).toBe('3 entries from 2 people · 3 new on the table')
    expect(countsText(counts, false)).toBe('3 entries from 2 people')
    expect(kindCountsText(counts)).toBe('1 visit · 2 cooks')
    expect(countsText(countsOf([visit({ id: 'v1' })]))).toBe('1 entry from 1 person')
    expect(countsText(countsOf([], 2))).toBe('2 new on the table')
    expect(countsText(countsOf([]))).toBe('')
  })

  it('puts the newest subject first', () => {
    const subjects = [
      { kind: 'restaurant' as const, subject: { id: 'a', created: '2026-11-17T10:00:00.000Z' } },
      { kind: 'recipe' as const, subject: { id: 'b', created: '2026-11-18T10:00:00.000Z' } },
      { kind: 'pantryItem' as const, subject: { id: 'c', created: '2026-11-17T10:00:00.000Z' } },
    ] as unknown as Parameters<typeof newestSubjectsFirst>[0]
    expect(newestSubjectsFirst(subjects).map((s) => s.subject.id)).toEqual(['b', 'c', 'a'])
  })
})

describe('the memories', () => {
  const week = weekOf('2026-11-23', zone)

  it('shifts 29 February to 28 February in a year without it', () => {
    expect(shiftYears('2028-02-29', -1)).toBe('2027-02-28')
    expect(shiftYears('2028-02-29', -4)).toBe('2024-02-29')
    expect(memoryRange(weekOf('2028-02-28', zone), 1)).toEqual({ gte: '2027-02-28', lte: '2027-03-05' })
  })

  it('has the dates of two months at the turn of the year', () => {
    expect(memoryRange(weekOf('2026-12-30', zone), 1)).toEqual({ gte: '2025-12-28', lte: '2026-01-03' })
    expect(memoryRangeText({ gte: '2025-12-28', lte: '2026-01-03' })).toBe('28 December 2025 – 3 January 2026')
    expect(memoryRangeText({ gte: '2025-11-16', lte: '2025-11-22' })).toBe('16–22 November 2025')
  })

  it('looks back to the year of the oldest entry and at most five years', () => {
    expect(memoryYearsBack(week, null)).toEqual([])
    expect(memoryYearsBack(week, '2026-01-04')).toEqual([])
    expect(memoryYearsBack(week, '2025-11-29')).toEqual([1])
    expect(memoryYearsBack(week, '2023-01-01')).toEqual([1, 2, 3])
    expect(memoryYearsBack(week, '1990-01-01')).toEqual([1, 2, 3, 4, 5])
  })

  it('puts an entry of today first, even with a low overall', () => {
    const entries = [
      visit({ id: 'v1', date: '2025-11-24', overall: 9.5, photos: true }),
      visit({ id: 'v2', date: '2025-11-28', overall: 3 }),
      visit({ id: 'v3', date: '2025-11-25', overall: 8 }),
    ]
    expect(pickMemories(entries, 1, '2026-11-28')).toEqual([
      { entry: entries[1], onThisDay: true },
      { entry: entries[0], onThisDay: false },
    ])
    expect(pickMemories(entries, 1, null).map((m) => m.entry.id)).toEqual(['v1', 'v3'])
  })

  it('ranks photos, then the overall, then the newest created', () => {
    const entries = [
      visit({ id: 'v1', date: '2025-11-24', overall: 9 }),
      visit({ id: 'v2', date: '2025-11-24', overall: 6, photos: true }),
      visit({ id: 'v3', date: '2025-11-24', overall: 9, created: '2026-11-18T10:00:00.000Z' }),
    ]
    expect(pickMemories(entries, 1, null).map((m) => m.entry.id)).toEqual(['v2', 'v3'])
  })

  it('keeps the nearest three years with memories', () => {
    const byYear = new Map([
      [1, []],
      [2, [cook({ id: 'c2', date: '2024-11-25' })]],
      [3, [cook({ id: 'c3', date: '2023-11-25' })]],
      [4, [cook({ id: 'c4', date: '2022-11-25' })]],
      [5, [cook({ id: 'c5', date: '2021-11-25' })]],
    ])
    expect(memoriesOf(week, byYear, null).map((y) => y.yearsBack)).toEqual([2, 3, 4])
    expect(memoryHeading(1)).toBe('A year ago this week')
    expect(memoryHeading(3)).toBe('3 years ago this week')
  })

  it('matches 29 February of today with 28 February of a year without it', () => {
    const entries = [cook({ id: 'c1', date: '2027-02-28', overall: 2 }), cook({ id: 'c2', date: '2027-03-01', overall: 9 })]
    expect(pickMemories(entries, 1, '2028-02-29')[0]).toEqual({ entry: entries[0], onThisDay: true })
  })
})

describe('the archive', () => {
  it('groups the entries by the week of their created in the zone', () => {
    const entries = [
      visit({ id: 'v1', created: '2026-11-23T10:00:00.000Z' }),
      visit({ id: 'v2', created: '2026-11-22T23:30:00.000Z' }),
      visit({ id: 'v3', created: '2026-11-22T22:30:00.000Z' }),
      visit({ id: 'v4', created: '2026-11-02T10:00:00.000Z' }),
    ]
    expect(groupByWeek(entries, zone).map((g) => `${g.week.monday}:${g.entries.map((e) => e.id).join(',')}`)).toEqual([
      '2026-11-23:v1,v2',
      '2026-11-16:v3',
      '2026-11-02:v4',
    ])
  })
})
