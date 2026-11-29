import { type Locator, type Page, expect } from '@playwright/test'

// The browsers of the tests have the time zone of this process. The weeks
// of the UI then match these helpers. See decision 00013.

// localDay gives the date of an instant in the zone of this process.
export function localDay(instant: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${instant.getFullYear()}-${pad(instant.getMonth() + 1)}-${pad(instant.getDate())}`
}

// mondayOf gives the Monday of the week of an instant plus the weeks.
export function mondayOf(instant: Date, weeks = 0): string {
  const noon = new Date(instant.getFullYear(), instant.getMonth(), instant.getDate(), 12)
  noon.setDate(noon.getDate() - ((noon.getDay() + 6) % 7) + 7 * weeks)
  return localDay(noon)
}

// weekPathOf gives the page of the week in which an entry was written.
export function weekPathOf(created: string): string {
  return `/weeks/${mondayOf(new Date(created))}`
}

// everyEntryLink finds the link of an entry in "Every entry". It loads more
// entries until the link shows. Other tests add entries to the same week.
export async function everyEntryLink(page: Page, name: string): Promise<Locator> {
  const region = page.getByRole('region', { name: 'Every entry' })
  const link = region.getByRole('link', { name })
  await expect(region).toBeVisible()
  const more = page.getByRole('button', { name: 'Load more entries' })
  const rows = region.getByRole('listitem')
  while ((await link.count()) === 0 && (await more.count()) > 0) {
    const before = await rows.count()
    await more.click()
    // The button can go away with the last entries. The next check then
    // waits for the new rows.
    await expect(rows).not.toHaveCount(before)
  }
  return link
}
