import type { Restaurant } from '@olive/sdk'
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import ParentCard from '@/components/app/ParentCard.vue'
import ScoreSummary from '@/components/app/ScoreSummary.vue'
import { expectAccessible } from './axe'

const rating = { space: 7, service: 8, food: 9, price: 6.5 }

function labels(w: ReturnType<typeof mount>) {
  return w.findAll('[role=img]').map((e) => e.attributes('aria-label'))
}

describe('the main score', () => {
  const restaurant = {
    id: 'k3x9m2p7q1w8z4a',
    name: "Luigi's",
    tags: new Set(['pasta']),
    reviewCount: 5,
    rating,
    cover: null,
    favorite: false,
  } as unknown as Restaurant

  it('is the large number of a card', async () => {
    const w = mount(ParentCard, { props: { parent: restaurant, kind: 'restaurant' }, attachTo: document.body.appendChild(document.createElement('div')) })
    expect(labels(w)).toEqual(['Food: 9 out of 10'])
    expect(w.text().replace(/\s+/g, ' ')).toContain('5 reviews')
    await expectAccessible(w.element)
  })

  it('does not show for a subject without reviews', () => {
    const w = mount(ParentCard, { props: { parent: { ...restaurant, rating: null, reviewCount: 0 }, kind: 'restaurant' } })
    expect(labels(w)).toEqual([])
    expect(w.text()).toContain('No reviews yet')
  })

  it('is first in the score block', async () => {
    const w = mount(ScoreSummary, { props: { scores: rating, kind: 'restaurant' }, attachTo: document.body.appendChild(document.createElement('div')) })
    expect(labels(w)).toEqual(['Food: 9 out of 10', 'Service: 8 out of 10', 'Space: 7 out of 10', 'Value: 6.5 out of 10'])
    await expectAccessible(w.element)
  })
})
