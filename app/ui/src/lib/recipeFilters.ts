import type { FilterDef, FilterValue, Option } from '@/components/ui/filter-bar'
import { formatMinutes } from '@/lib/format'
import { recipeScoreFields } from '@/lib/reviews'
import { averageMinimums, bestSort, scoreFilterDefs, scoreFilterParams } from '@/lib/scoreFilters'
import { tagSuggester } from '@/lib/tags'

// The filters and the sorts of the recipes page. See decision 00004.

const totalTimes = [15, 30, 45, 60, 120]

export const recipeFilterDefs: FilterDef[] = [
  { key: 'search', label: 'Search recipes', type: 'search', placeholder: 'Search recipes', chip: (v) => `Search: ${v}` },
  { key: 'tags', label: 'Tags', type: 'tags', help: 'Shows recipes with at least one of the tags.', suggest: tagSuggester('recipes', { onlyUsed: true }), chip: (v) => `Tag: ${v}` },
  ...scoreFilterDefs(recipeScoreFields, averageMinimums, 'A score filter hides recipes without reviews.'),
  {
    key: 'total_time',
    label: 'Total time',
    type: 'select',
    options: totalTimes.map((n) => ({ value: String(n), label: `${formatMinutes(n)} or less` })),
    help: 'Recipes without a total time do not match.',
    chip: (v) => `Total time: ${formatMinutes(Number(v))} or less`,
  },
]

export const recipeSortOptions: Option[] = [
  bestSort(recipeScoreFields),
  { value: '-created', label: 'Newest' },
  { value: 'total_time', label: 'Quickest' },
  { value: 'name', label: 'Name' },
]

// oldRecipeSortOptions are the sorts that only a link can select.
export const oldRecipeSortOptions: Option[] = [
  { value: 'created', label: 'Oldest' },
  { value: '-total_time', label: 'Longest' },
  { value: '-name', label: 'Name, Z to A' },
  { value: '-updated', label: 'Recently updated' },
]

// recipeFilterParams changes the filters to the query parameters of the SDK.
export function recipeFilterParams(f: Record<string, FilterValue>) {
  const tags = f.tags as string[] | undefined
  const totalTime = Number(f.total_time)
  return {
    search: typeof f.search === 'string' ? f.search : undefined,
    tagsHasAny: tags?.length ? tags : undefined,
    ...scoreFilterParams(f, ['taste', 'ease', 'instructions', 'value']),
    totalTime: f.total_time !== undefined && Number.isInteger(totalTime) ? { lte: totalTime } : undefined,
    listEq: typeof f.list === 'string' ? f.list : undefined,
  }
}
