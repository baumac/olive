import type { FilterDef, FilterValue, Option } from '@/components/ui/filter-bar'
import { type ReviewKind, kinds } from '@/lib/reviewKinds'
import { bestSort, scoreFilterDefs, scoreFilterParams } from '@/lib/scoreFilters'

// The review filters and sorts of the restaurant, recipe, and pantry item
// pages and the reviewer pages.

const search: FilterDef = { key: 'search', label: 'Search reviews', type: 'search', placeholder: 'Search reviews', chip: (v) => `Search: ${v}` }
const scoreMinimums = [10, 9, 8, 7, 6, 5, 4, 3, 2, 1]

export function reviewFilterDefsOf(kind: ReviewKind): FilterDef[] {
  return [search, ...scoreFilterDefs(kinds[kind].scoreFields, scoreMinimums)]
}

// reviewDefaultSort puts the newest occasion first. See decision 00005.
export const reviewDefaultSort = '-date'

export function reviewSortOptionsOf(kind: ReviewKind): Option[] {
  return [
    { value: reviewDefaultSort, label: `Newest ${kinds[kind].occasion}` },
    bestSort(kinds[kind].scoreFields),
  ]
}

// writtenSortOptions sort by the time that the user wrote the review.
const writtenSortOptions: Option[] = [
  { value: '-created', label: 'Newest written' },
  { value: 'created', label: 'Oldest written' },
]

// oldReviewSortOptions are the sorts that only a link can select.
export const oldReviewSortOptions: Option[] = [
  { value: 'date', label: `Oldest ${kinds.restaurant.occasion}` },
  ...writtenSortOptions,
  { value: '-service', label: 'Best service' },
  { value: '-space', label: 'Best space' },
  { value: '-price', label: 'Best value' },
  { value: 'title', label: 'Title, A to Z' },
]

export const oldRecipeReviewSortOptions: Option[] = [
  { value: 'date', label: `Oldest ${kinds.recipe.occasion}` },
  ...writtenSortOptions,
  { value: '-ease', label: 'Easiest' },
  { value: '-instructions', label: 'Clearest steps' },
  { value: '-value', label: 'Best value' },
  { value: 'title', label: 'Title, A to Z' },
]

export const oldPantryItemReviewSortOptions: Option[] = [
  { value: 'date', label: `Oldest ${kinds.pantryItem.occasion}` },
  ...writtenSortOptions,
  { value: '-aroma', label: 'Best aroma' },
  { value: '-texture', label: 'Best texture' },
  { value: '-value', label: 'Best value' },
  { value: 'title', label: 'Title, A to Z' },
]

const oldSortOptionsOf: Record<ReviewKind, Option[]> = {
  restaurant: oldReviewSortOptions,
  recipe: oldRecipeReviewSortOptions,
  pantryItem: oldPantryItemReviewSortOptions,
}

export function oldReviewSortOptionsOf(kind: ReviewKind): Option[] {
  return oldSortOptionsOf[kind]
}

// reviewSortParam puts the newest of the reviews with one main score first.
// The other sorts go to the API without a change.
export function reviewSortParam(kind: ReviewKind, sort: string): string {
  return sort === bestSort(kinds[kind].scoreFields).value ? `${sort},${reviewDefaultSort}` : sort
}

// reviewFilterParamsOf changes the filters to the query parameters of the
// SDK.
export function reviewFilterParamsOf(kind: ReviewKind, f: Record<string, FilterValue>): Record<string, unknown> {
  return {
    search: typeof f.search === 'string' ? f.search : undefined,
    ...scoreFilterParams(f, kinds[kind].scoreFields.map((s) => s.name)),
  }
}
