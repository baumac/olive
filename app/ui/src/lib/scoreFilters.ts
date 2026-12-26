import type { FilterDef, FilterValue, Option } from '@/components/ui/filter-bar'
import type { ScoreField } from './reviews'

// The score filters and the main score sort of all lists. The main score
// comes first. See decision 00005.

// averageMinimums are the values of the filters of an average.
export const averageMinimums = [9, 8, 7, 6, 5]

export function scoreFilterDefs(fields: ScoreField[], minimums: number[], help?: string): FilterDef[] {
  const options = minimums.map((n) => ({ value: String(n), label: `${n} or more` }))
  const def = (key: string, label: string): FilterDef => ({ key, label, type: 'select', options, chip: (v) => `${label}: ${v} or more` })
  const [main, ...others] = fields.map((f) => def(f.name, f.label))
  return [{ ...main!, help }, ...others]
}

export type ScoreMinimums<K extends string> = Partial<Record<K, { gte: number }>>

// scoreFilterParams changes the score filters to the query parameters of
// the SDK. Other values than a number give no parameter.
export function scoreFilterParams<K extends string>(filters: Record<string, FilterValue>, names: readonly K[]): ScoreMinimums<K> {
  const out: ScoreMinimums<K> = {}
  for (const name of names) {
    const value = Number(filters[name])
    if (Number.isInteger(value) && value > 0) {
      out[name] = { gte: value }
    }
  }
  return out
}

export function bestSort(fields: ScoreField[]): Option {
  return { value: `-${fields[0]!.name}`, label: `Best ${fields[0]!.label.toLowerCase()}` }
}
