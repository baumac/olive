import type { Location, Place, Restaurant } from '@olive/sdk'
import { ResponseError } from '@olive/sdk'
import type { VueWrapper } from '@vue/test-utils'
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'
import LocationField from '@/components/app/LocationField.vue'
import { fieldErrors, placesApi, restaurantsApi } from '@/lib/api'
import { saveDraft } from '@/lib/drafts'
import { clearSession, saveSession } from '@/lib/session'
import RestaurantFormPage from '@/pages/RestaurantFormPage.vue'
import { loadMapConfig, resetMapConfig } from '@/lib/mapConfig'
import { formatMapPosition, mapBox, osmLink, parseCoordinate, parseMapPosition, roundCoordinate, sameLocation } from '@/lib/places'
import { expectAccessible } from './axe'

const canSole: Place = {
  name: 'Can Solé',
  location: { latitude: 41.3766, longitude: 2.1893, address: 'Carrer de Sant Carles 4, 08003 Barcelona', placeId: 'osm:N1' },
}
const house: Place = { location: { latitude: 41.377, longitude: 2.19, address: 'Carrer de Sant Carles 6, 08003 Barcelona' } }

function mountField(props: Record<string, unknown> = {}) {
  const el = document.createElement('div')
  document.body.appendChild(el)
  return mount(LocationField, { props: { id: 'location', ...props }, attachTo: el })
}

function button(w: VueWrapper, text: string) {
  return w.findAll('button').find((b) => b.text() === text)!
}

describe('places', () => {
  it('compares locations with their place ID', () => {
    expect(sameLocation(null, null)).toBe(true)
    expect(sameLocation(canSole.location, null)).toBe(false)
    expect(sameLocation(canSole.location, { ...canSole.location })).toBe(true)
    expect(sameLocation(canSole.location, { ...canSole.location, placeId: undefined })).toBe(false)
    expect(sameLocation(house.location, { ...house.location, placeId: undefined })).toBe(true)
  })

  it('reads coordinates with a point or a comma', () => {
    expect(parseCoordinate(' 41.3766 ', 90)).toBe(41.3766)
    expect(parseCoordinate('-2,5', 180)).toBe(-2.5)
    expect(parseCoordinate('0', 90)).toBe(0)
    for (const bad of ['', '91', '1e2', '41.', 'north', '1.2.3']) {
      expect(parseCoordinate(bad, 90)).toBeNull()
    }
  })

  it('maps the errors of a location to the location', () => {
    const problem = {
      type: 'about:blank',
      title: 'Unprocessable Content',
      status: 422,
      errors: [
        { property: 'location.address', message: 'must have 1 to 255 characters' },
        { property: 'location.latitude', message: 'must be between -90 and 90' },
      ],
    }
    expect(fieldErrors(problem)).toEqual({ location: 'Must have 1 to 255 characters.' })
  })
})

describe('maps', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    resetMapConfig()
  })

  it('changes the view of a map to a box of the API', () => {
    expect(mapBox({ west: 2.1, south: 41.3, east: 2.2, north: 41.4 })).toEqual({ west: 2.1, south: 41.3, east: 2.2, north: 41.4 })
    // The view goes across the 180th meridian.
    expect(mapBox({ west: 170, south: -30, east: 200, north: 0 })).toEqual({ west: 170, south: -30, east: -160, north: 0 })
    expect(mapBox({ west: -190, south: -30, east: -170, north: 0 })).toEqual({ west: 170, south: -30, east: -170, north: 0 })
    // The view shows the world more than one time.
    expect(mapBox({ west: -300, south: -95, east: 300, north: 95 })).toEqual({ west: -180, south: -90, east: 180, north: 90 })
    expect(mapBox({ west: 100, south: 0, east: 180, north: 10 })).toEqual({ west: 100, south: 0, east: 180, north: 10 })
    // A view that moved by one world is the same box.
    expect(mapBox({ west: 362.1, south: 41.3, east: 362.2, north: 41.4 }).west).toBeCloseTo(2.1)
  })

  it('writes the position of a map for the URL', () => {
    expect(formatMapPosition({ center: { latitude: 41.387412345, longitude: 2.168601 }, zoom: 13 })).toBe('41.38741,2.1686,13')
    expect(formatMapPosition({ center: { latitude: -33.9, longitude: 190 }, zoom: 4.6 })).toBe('-33.9,-170,5')
  })

  it('reads the position of a map from the URL', () => {
    expect(parseMapPosition('41.3874,2.1686,13')).toEqual({ center: { latitude: 41.3874, longitude: 2.1686 }, zoom: 13 })
    expect(parseMapPosition('41.387412345,-190,25')).toEqual({ center: { latitude: 41.38741, longitude: 170 }, zoom: 19 })
    expect(parseMapPosition('0,0,0')).toEqual({ center: { latitude: 0, longitude: 0 }, zoom: 2 })
    for (const bad of [undefined, '', '41.3,2.1', '41.3,2.1,13,1', '91,2,13', 'a,b,c', '1e2,2,13', '41.3,,13', ' 41.3,2.1,13']) {
      expect(parseMapPosition(bad)).toBeNull()
    }
    const p = parseMapPosition('41.38741,2.1686,13')
    expect(p && formatMapPosition(p)).toBe('41.38741,2.1686,13')
  })

  it('rounds a coordinate to 6 decimals', () => {
    expect(roundCoordinate(41.390847123456)).toBe(41.390847)
    expect(roundCoordinate(-2.1495444)).toBe(-2.149544)
  })

  it('makes a link to OpenStreetMap', () => {
    expect(osmLink({ latitude: 41.3766, longitude: 2.1893 })).toBe('https://www.openstreetmap.org/?mlat=41.3766&mlon=2.1893#map=18/41.3766/2.1893')
  })

  it('loads the map config one time', async () => {
    const tiles = 'https://tiles.example.com/{z}/{x}/{y}.png'
    const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ tiles, attribution: '© Example' })))
    vi.stubGlobal('fetch', fetch)
    expect(await loadMapConfig()).toEqual({ tiles, attribution: '© Example' })
    expect(await loadMapConfig()).toEqual({ tiles, attribution: '© Example' })
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(fetch).toHaveBeenCalledWith('/map-config.json')
  })

  it('loads the map config again after a failed request', async () => {
    vi.stubEnv('DEV', false)
    const tiles = 'https://tiles.example.com/{z}/{x}/{y}.png'
    const fetch = vi
      .fn()
      .mockRejectedValueOnce(new TypeError('offline'))
      .mockResolvedValue(new Response(JSON.stringify({ tiles, attribution: '' })))
    vi.stubGlobal('fetch', fetch)
    expect(await loadMapConfig()).toBeNull()
    expect(await loadMapConfig()).toEqual({ tiles, attribution: '' })
    expect(fetch).toHaveBeenCalledTimes(2)
    vi.unstubAllEnvs()
  })

  it('has no map config when the maps are off or the request fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ tiles: '', attribution: '' }))))
    expect(await loadMapConfig()).toBeNull()
    resetMapConfig()
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('no', { status: 500 })))
    vi.stubEnv('DEV', false)
    expect(await loadMapConfig()).toBeNull()
    vi.unstubAllEnvs()
  })
})

describe('LocationField', () => {
  // Vue ignores a click with a time before its listener. The clock therefore
  // stays real.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    // jsdom has no layout for a map.
    resetMapConfig()
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ tiles: '', attribution: '' }))))
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
    resetMapConfig()
  })

  it('searches after a delay and selects a place', async () => {
    const search = vi.spyOn(placesApi, 'searchPlaces').mockResolvedValue({ items: [canSole, house] })
    const w = mountField()
    const input = w.get('input[type=search]')

    await input.setValue('ca')
    await vi.advanceTimersByTimeAsync(1000)
    expect(search).not.toHaveBeenCalled()

    await input.setValue('can')
    await input.setValue('can sole')
    await vi.advanceTimersByTimeAsync(1000)
    await flushPromises()
    expect(search).toHaveBeenCalledTimes(1)
    expect(search).toHaveBeenCalledWith({ search: 'can sole', latitude: 41.3874, longitude: 2.1686 })
    expect(w.get('[role=status]').text()).toBe('2 places found')
    const buttons = w.findAll('ul button')
    expect(buttons.map((b) => b.text())).toEqual(['Can SoléCarrer de Sant Carles 4, 08003 Barcelona', 'Carrer de Sant Carles 6, 08003 Barcelona'])
    vi.useRealTimers()
    await expectAccessible(w.element)

    await buttons[0]!.trigger('click')
    expect(w.emitted('update:modelValue')).toEqual([[canSole.location]])
    expect(w.emitted('selected')).toEqual([[canSole]])
    await w.setProps({ modelValue: canSole.location })
    expect(w.text()).toContain('Selected location: Carrer de Sant Carles 4, 08003 Barcelona')
    expect(w.findAll('ul button')).toHaveLength(0)
  })

  it('opens the fields by hand when the search fails', async () => {
    vi.spyOn(placesApi, 'searchPlaces').mockRejectedValue(new ResponseError(new Response('{}', { status: 503 })))
    const w = mountField()
    await w.get('input[type=search]').setValue('can sole')
    await vi.advanceTimersByTimeAsync(1000)
    await flushPromises()
    expect(w.text()).toContain('The place search does not answer.')

    await w.get('input[name=address]').setValue(' Carrer Nou 1 ')
    await w.get('input[name=latitude]').setValue('41,38')
    expect(w.emitted('update:modelValue')).toBeUndefined()
    await w.get('input[name=longitude]').setValue('2.19')
    expect(w.emitted('update:modelValue')?.at(-1)).toEqual([{ address: 'Carrer Nou 1', latitude: 41.38, longitude: 2.19 }])
    await w.get('input[name=longitude]').setValue('200')
    expect(w.emitted('update:modelValue')?.at(-1)).toEqual([null])
    vi.useRealTimers()
    await expectAccessible(w.element)
  })

  it('keeps the search box and its focus when the search fails', async () => {
    const search = vi.spyOn(placesApi, 'searchPlaces').mockRejectedValue(new ResponseError(new Response('{}', { status: 503 })))
    const w = mountField()
    const input = w.get<HTMLInputElement>('input[type=search]')
    input.element.focus()
    await input.setValue('can sole')
    await vi.advanceTimersByTimeAsync(1000)
    await flushPromises()
    expect(document.activeElement).toBe(input.element)
    expect(input.element.value).toBe('can sole')
    await w.get('input[name=address]').setValue('Carrer Nou 1')

    // A second failure keeps the address.
    await button(w, 'Try again').trigger('click')
    expect(document.activeElement).toBe(input.element)
    await vi.advanceTimersByTimeAsync(0)
    await flushPromises()
    expect(search).toHaveBeenCalledTimes(2)
    expect(w.get<HTMLInputElement>('input[name=address]').element.value).toBe('Carrer Nou 1')

    // The search answers again. Only a selected place replaces the fields.
    search.mockResolvedValue({ items: [canSole] })
    await button(w, 'Try again').trigger('click')
    await vi.advanceTimersByTimeAsync(0)
    await flushPromises()
    expect(search.mock.lastCall![0]).toMatchObject({ search: 'can sole' })
    expect(w.text()).not.toContain('The place search does not answer.')
    expect(w.get<HTMLInputElement>('input[name=address]').element.value).toBe('Carrer Nou 1')
    await w.get('ul button').trigger('click')
    expect(w.emitted('update:modelValue')?.at(-1)).toEqual([canSole.location])
    expect(w.find('input[name=address]').exists()).toBe(false)
  })

  it('keeps the fields by hand when an earlier search fails', async () => {
    vi.spyOn(placesApi, 'searchPlaces').mockRejectedValue(new ResponseError(new Response('{}', { status: 503 })))
    const w = mountField()
    await w.get('input[type=search]').setValue('can sole')
    await button(w, 'Enter the location by hand').trigger('click')
    await w.get('input[name=address]').setValue('Carrer Nou 1')
    await vi.advanceTimersByTimeAsync(1000)
    await flushPromises()
    expect(w.get<HTMLInputElement>('input[name=address]').element.value).toBe('Carrer Nou 1')
    await button(w, 'Search for the place').trigger('click')
    expect(w.find('input[type=search]').exists()).toBe(true)
    expect(w.find('input[name=address]').exists()).toBe(false)
  })

  describe('with the position of the device', () => {
    let give: (p: unknown) => void
    let refuse: (e: unknown) => void

    beforeEach(() => {
      vi.stubGlobal('navigator', {
        userAgent: navigator.userAgent,
        geolocation: {
          getCurrentPosition(ok: (p: unknown) => void, fail: (e: unknown) => void) {
            give = ok
            refuse = fail
          },
        },
      })
    })

    async function locate() {
      const w = mountField()
      await button(w, 'Enter the location by hand').trigger('click')
      await w.get('input[name=address]').setValue('Carrer Nou 1')
      await button(w, 'Use my current location').trigger('click')
      return w
    }

    it('sets the exact point', async () => {
      const w = await locate()
      give({ coords: { latitude: 41.3766121, longitude: 2.1893494 } })
      await flushPromises()
      expect(w.emitted('update:modelValue')?.at(-1)).toEqual([{ address: 'Carrer Nou 1', latitude: 41.376612, longitude: 2.189349 }])
    })

    it('refuses a position with a large error', async () => {
      const w = await locate()
      give({ coords: { latitude: 41.3766121, longitude: 2.1893494, accuracy: 3000 } })
      await flushPromises()
      expect(w.get('[role=alert]').text()).toContain('does not know its location well enough')
      expect(w.get<HTMLInputElement>('input[name=latitude]').element.value).toBe('')
    })

    it('keeps a point that the person sets during the wait', async () => {
      const w = await locate()
      await w.get('input[name=latitude]').setValue('40')
      give({ coords: { latitude: 41.3766121, longitude: 2.1893494 } })
      await flushPromises()
      expect(w.get<HTMLInputElement>('input[name=latitude]').element.value).toBe('40')
    })

    it('tells why there is no position and keeps the address', async () => {
      const w = await locate()
      refuse({ code: 1, PERMISSION_DENIED: 1 })
      await flushPromises()
      expect(w.get('[role=alert]').text()).toContain('Allow the location for this site')
      expect(w.get<HTMLInputElement>('input[name=address]').element.value).toBe('Carrer Nou 1')
    })
  })

  it('tells which part of the location is missing', async () => {
    const w = mountField({ invalid: true })
    const expectError = async (message: string, selector: string) => {
      expect(w.vm.check()).toBe(message)
      await w.vm.$nextTick()
      w.vm.focus()
      expect(document.activeElement).toBe(w.get(selector).element)
      expect(w.findAll('[aria-invalid=true]').map((e) => e.element)).toEqual([w.get(selector).element])
    }
    await expectError('Search for the place and select it, or enter the location by hand.', 'input[type=search]')
    await button(w, 'Enter the location by hand').trigger('click')
    await expectError('Enter the address.', 'input[name=address]')
    await w.get('input[name=address]').setValue('Carrer Nou 1')
    await expectError('Enter a latitude from -90 to 90.', 'input[name=latitude]')
    await w.get('input[name=latitude]').setValue('41.38')
    await expectError('Enter a longitude from -180 to 180.', 'input[name=longitude]')
    await w.get('input[name=longitude]').setValue('2.19')
    expect(w.vm.check()).toBe('')
  })

  it('keeps the place ID when the fields by hand do not change', async () => {
    const w = mountField({ modelValue: canSole.location })
    await w.get('button').trigger('click')
    expect((w.get('input[name=address]').element as HTMLInputElement).value).toBe(canSole.location.address)
    expect(w.emitted('update:modelValue')).toBeUndefined()
    await w.get('input[name=address]').setValue('Carrer Nou 1')
    expect(w.emitted('update:modelValue')?.at(-1)).toEqual([{ address: 'Carrer Nou 1', latitude: 41.3766, longitude: 2.1893 }])
  })

  it('names the address field only Address', async () => {
    const w = mountField()
    await w.get('button').trigger('click')
    const input = w.get('input[name=address]')
    expect(input.attributes('id')).toBe('location')
    expect(document.getElementById(input.attributes('aria-labelledby')!)?.textContent).toBe('Address')
  })

  it('keeps the search after a 429', async () => {
    vi.spyOn(placesApi, 'searchPlaces').mockRejectedValue(
      new ResponseError(new Response('{}', { status: 429, headers: { 'Retry-After': '12' } })),
    )
    const w = mountField()
    await w.get('input[type=search]').setValue('can sole')
    await vi.advanceTimersByTimeAsync(1000)
    await flushPromises()
    expect(w.text()).toContain('Too many searches. Try again in 12 seconds.')
    expect(w.find('input[type=search]').exists()).toBe(true)
    expect(w.find('input[name=address]').exists()).toBe(false)
  })

  it('stops searching after a 401', async () => {
    vi.spyOn(placesApi, 'searchPlaces').mockRejectedValue(new ResponseError(new Response('{}', { status: 401 })))
    const w = mountField()
    await w.get('input[type=search]').setValue('can sole')
    await vi.advanceTimersByTimeAsync(1000)
    await flushPromises()
    expect(w.text()).not.toContain('Searching')
    expect(w.find('input[name=address]').exists()).toBe(false)
  })
})

describe('RestaurantFormPage drafts', () => {
  const user = { id: 'u5n1c8r3t6y0b2e', email: 'ana@example.com', name: 'Ana', approved: true, created: '2024-11-04T01:26:55.002Z', updated: '2024-11-04T01:26:55.002Z' }
  const restaurant: Restaurant = {
    id: 'k3x9m2p7q1w8z4a',
    name: 'Old Place',
    location: { latitude: 41.39, longitude: 2.17, address: 'Carrer Vell 1' },
    creator: { id: user.id, name: 'Ana' },
    reviewCount: 2,
    rating: null,
    cover: null,
    favorite: false,
    ownReviewCount: 0,
    created: user.created,
    updated: user.updated,
  }

  afterEach(() => {
    vi.restoreAllMocks()
    clearSession()
  })

  async function mountWithDraft(stored: Location, creator = restaurant.creator) {
    saveSession({ token: 't', expires: '2099-01-01T00:00:00.000Z', user })
    vi.spyOn(restaurantsApi, 'getRestaurant').mockResolvedValue({ ...restaurant, location: stored, creator })
    vi.spyOn(restaurantsApi, 'listRestaurantReviews').mockResolvedValue({ items: [], nextCursor: null })
    vi.spyOn(restaurantsApi, 'listRestaurants').mockResolvedValue({ items: [], nextCursor: null })
    saveDraft(`restaurant:${restaurant.id}`, { name: 'Renamed', description: 'Draft', tags: [], location: canSole.location, website: '', phone: '', openingHours: '', priceLevel: null })
    const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/:p(.*)*', component: { render: () => null } }] })
    const w = mount(RestaurantFormPage, { props: { restaurantId: restaurant.id }, global: { plugins: [router] }, attachTo: document.body })
    await flushPromises()
    return w
  }

  it('checks for near restaurants without the exact point', async () => {
    const w = await mountWithDraft(house.location)
    const at = (id: string, latitude: number) => ({ ...restaurant, id, name: id, location: { latitude, longitude: 2.1893494, address: 'Carrer Nou 1' } })
    // One degree of latitude is about 111 km.
    const list = vi.spyOn(restaurantsApi, 'listRestaurants').mockResolvedValue({ items: [at('at60', 41.3771521), at('at100', 41.3775121)], nextCursor: null })
    w.getComponent(LocationField).vm.$emit('update:modelValue', { latitude: 41.3766121, longitude: 2.1893494, address: 'Carrer Nou 1' })
    await flushPromises()
    expect(list.mock.lastCall![0]).toMatchObject({ near: { latitude: 41.377, longitude: 2.189, radius: 155 } })
    expect(w.text()).toContain('at60')
    expect(w.text()).not.toContain('at100')
    w.unmount()
  })

  it('takes the drafted location of a user who is not the creator', async () => {
    const w = await mountWithDraft(house.location, { id: 'u2g6k0m4o8q1s5w', name: 'Joe' })
    expect((w.get('input[name=name]').element as HTMLInputElement).value).toBe('Renamed')
    expect(w.text()).toContain('Selected location: Carrer de Sant Carles 4, 08003 Barcelona')
    w.unmount()
  })
})
