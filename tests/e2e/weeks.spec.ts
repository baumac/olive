import { uniqueTag } from '../api'
import { expect, test } from '../fixtures'
import { everyEntryLink, localDay, mondayOf, weekPathOf } from '../weeks'

// The weekly digests of decision 00013. All projects of one run share one
// app and one week. The tests check only their own entries.

test('the home links the current week, and its page has the entry', async ({ page, api, user }) => {
  const name = uniqueTag('Week Grill')
  const restaurant = await api.createRestaurant(user, { name })
  const review = await api.createReview(user, restaurant.id, { space: 8, service: 8, food: 8, price: 8, title: 'Smoky ribs' })

  await page.goto('/')
  const thisWeek = page.getByRole('region', { name: 'This week so far' })
  await expect(thisWeek.getByRole('listitem').first()).toBeVisible()
  await thisWeek.getByRole('link', { name: 'Open this week' }).click()
  await expect(page).toHaveURL(new RegExp(`${weekPathOf(review.created)}$`))
  await expect(page.getByText('In progress')).toBeVisible()
  await expect(await everyEntryLink(page, `${name}: Smoky ribs`)).toBeVisible()
})

test('another day of a week opens its Monday and keeps the kind', async ({ page, api, user }) => {
  const name = uniqueTag('Week Dal')
  const recipe = await api.createRecipe(user, { name })
  const review = await api.createRecipeReview(user, recipe.id, { taste: 8, ease: 8, instructions: 8, value: 8, title: 'Slow and rich' })
  const monday = weekPathOf(review.created)
  const wednesday = localDay(new Date(new Date(`${monday.slice(7)}T12:00:00`).getTime() + 2 * 86_400_000))

  await page.goto(`/weeks/${wednesday}?kind=recipes`)
  await expect(page).toHaveURL(new RegExp(`${monday}\\?kind=recipes$`))
  await expect(page.getByRole('navigation', { name: 'Show' }).getByRole('link', { name: 'Cooked' })).toHaveAttribute('aria-current', 'page')
  await expect(await everyEntryLink(page, `${name}: Slow and rich`)).toBeVisible()
})

test('a quiet week links the weeks around it', async ({ page }) => {
  await page.goto('/weeks/1901-01-09')
  await expect(page).toHaveURL(/\/weeks\/1901-01-07$/)
  await expect(page.getByRole('heading', { name: 'Week of 7 January 1901', level: 1 })).toBeVisible()
  await expect(page.getByText('A quiet week')).toBeVisible()
  await page.getByRole('navigation', { name: 'Weeks' }).getByRole('link', { name: 'All weeks' }).click()
  await expect(page.getByRole('heading', { name: 'All weeks', level: 1 })).toBeVisible()
})

test('a future week and a date that does not exist show the not found screen', async ({ page }) => {
  for (const path of [`/weeks/${mondayOf(new Date(), 1)}`, '/weeks/2026-02-30', '/weeks/abc', '/weeks/1899-12-25', '/weeks/9999-12-28']) {
    await page.goto(path)
    await expect(page.getByRole('heading', { name: 'We cannot find this page' }), path).toBeVisible()
  }
})

test('the archive has the current week in progress', async ({ page, api, user }) => {
  const restaurant = await api.createRestaurant(user, { name: uniqueTag('Archive Bar') })
  await api.createReview(user, restaurant.id, { space: 7, service: 7, food: 7, price: 7, title: 'Fine' })

  await page.goto('/weeks')
  await expect(page.getByText('The weeks with entries, the newest first.')).toBeVisible()
  const first = page.getByRole('main').getByRole('listitem').first()
  await expect(first.getByText('In progress')).toBeVisible()
  await expect(first.getByText(/so far$/)).toBeVisible()
  await first.getByRole('link').click()
  await expect(page).toHaveURL(new RegExp(`/weeks/${mondayOf(new Date())}$`))
})

test('the home shows a memory of this day a year ago', async ({ page, api, user }) => {
  const name = uniqueTag('Memory Pho')
  const now = new Date()
  const yearAgo = localDay(new Date(now.getFullYear() - 1, now.getMonth(), now.getDate() === 29 && now.getMonth() === 1 ? 28 : now.getDate()))
  const restaurant = await api.createRestaurant(user, { name })
  await api.createReview(user, restaurant.id, { date: yearAgo, space: 8, service: 8, food: 8, price: 8, title: 'Rare beef' })

  await page.goto('/')
  const memories = page.getByRole('region', { name: 'Memories' })
  const year = memories.getByRole('region', { name: 'A year ago this week' })
  await expect(year.getByRole('link', { name: `${name}: Rare beef` })).toBeVisible()
  await expect(year.getByRole('listitem').filter({ hasText: name }).getByText('On this day')).toBeVisible()
})
