<script setup lang="ts">
import type { Location, Place } from '@olive/sdk'
import { LocateFixedIcon, MapPinIcon } from 'lucide-vue-next'
import { computed, ref, watch } from 'vue'
import PlaceResults from '@/components/app/PlaceResults.vue'
import PlaceSearchCredit from '@/components/app/PlaceSearchCredit.vue'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { MapView } from '@/components/ui/map'
import type { MapPoint } from '@/components/ui/map'
import { useMapConfig } from '@/lib/mapConfig'
import { usePlaceSearch } from '@/composables/usePlaceSearch'
import { parseCoordinate, roundCoordinate } from '@/lib/places'
import { currentPosition, homePoint, positionFailureText } from '@/lib/preferredLocation'
import { checkName } from '@/lib/validation'

const props = defineProps<{
  id: string
  invalid?: boolean
  describedBy?: string
}>()

const location = defineModel<Location | null>({ default: null })
const emit = defineEmits<{ selected: [place: Place] }>()

const mapConfig = useMapConfig()
const byHand = ref(false)
// showSearch stays true after a failed search. The person can still be
// typing in the search box.
const showSearch = ref(true)
const { text, places, state, retryAfter, retry } = usePlaceSearch(homePoint)
const hand = ref({ address: '', latitude: '', longitude: '' })

watch(state, (next) => {
  // A second failure keeps the values of the fields.
  if (next === 'failed' && !byHand.value) {
    enterByHand()
  }
})

function select(place: Place) {
  location.value = place.location
  emit('selected', place)
  text.value = ''
  byHand.value = false
}

function hideSearch() {
  enterByHand()
  showSearch.value = false
}

function backToSearch() {
  byHand.value = false
  showSearch.value = true
}

// The retry removes its button. The search box then gets the focus.
function searchAgain() {
  retry()
  document.getElementById(props.id)?.focus()
}

function enterByHand() {
  const l = location.value
  hand.value = l
    ? { address: l.address, latitude: String(l.latitude), longitude: String(l.longitude) }
    : { address: '', latitude: '', longitude: '' }
  mapCenter.value = l ?? homePoint()
  mapZoom.value = l ? 17 : 13
  positionFailure.value = ''
  byHand.value = true
}

// handPoint is the point of the fields by hand, or null if they are not
// valid.
const handPoint = computed<MapPoint | null>(() => {
  const latitude = parseCoordinate(hand.value.latitude, 90)
  const longitude = parseCoordinate(hand.value.longitude, 180)
  return latitude !== null && longitude !== null ? { latitude, longitude } : null
})

// mapCenter moves only for a typed point after a blur. A click on the map
// then does not move the map under the pointer.
const mapCenter = ref<MapPoint>(homePoint())
const mapZoom = ref(13)

function centerOnPoint() {
  if (handPoint.value) {
    mapCenter.value = handPoint.value
  }
}

function pick(point: MapPoint) {
  hand.value = { ...hand.value, latitude: String(roundCoordinate(point.latitude)), longitude: String(roundCoordinate(point.longitude)) }
}

const canLocate = 'geolocation' in navigator
const locating = ref(false)
const positionFailure = ref('')

async function useCurrent() {
  const { latitude, longitude } = hand.value
  locating.value = true
  positionFailure.value = ''
  try {
    const point = await currentPosition({ exact: true })
    // A point that the person set during the wait stays.
    if (byHand.value && hand.value.latitude === latitude && hand.value.longitude === longitude) {
      pick(point)
      centerOnPoint()
      mapZoom.value = 17
    }
  } catch (reason) {
    positionFailure.value = positionFailureText(reason)
  } finally {
    locating.value = false
  }
}

type Part = 'search' | 'address' | 'latitude' | 'longitude'

const partIds = computed<Record<Part, string>>(() => ({
  search: props.id,
  // Without the search box, the form label is the label of the address.
  address: showSearch.value ? `${props.id}-address` : props.id,
  latitude: `${props.id}-latitude`,
  longitude: `${props.id}-longitude`,
}))

// wrongPart is the input with the error of the last check. null is for an
// error of the API.
const wrongPart = ref<Part | null>(null)

function isInvalid(part: Part) {
  return props.invalid && (wrongPart.value ?? (byHand.value ? 'address' : 'search')) === part ? 'true' : undefined
}

function findError(): [Part, string] | null {
  if (!byHand.value) {
    const message = location.value
      ? checkName(location.value.address, 'Enter the address.')
      : 'Search for the place and select it, or enter the location by hand.'
    return message ? ['search', message] : null
  }
  const address = checkName(hand.value.address, 'Enter the address.')
  if (address) {
    return ['address', address]
  }
  const { latitude, longitude } = hand.value
  if (mapConfig.value && !latitude.trim() && !longitude.trim()) {
    return ['latitude', 'Click the map to set the point, or enter the latitude and the longitude.']
  }
  if (parseCoordinate(latitude, 90) === null) {
    return ['latitude', 'Enter a latitude from -90 to 90.']
  }
  if (parseCoordinate(longitude, 180) === null) {
    return ['longitude', 'Enter a longitude from -180 to 180.']
  }
  return null
}

// check returns the error of the location, or an empty text.
function check(): string {
  const error = findError()
  wrongPart.value = error?.[0] ?? null
  return error?.[1] ?? ''
}

function focus() {
  document.getElementById(partIds.value[wrongPart.value ?? 'search'])?.focus()
}

defineExpose({ check, focus })

// A changed location by hand has no place ID. The fields must all be valid.
watch(
  hand,
  (h) => {
    if (!byHand.value) {
      return
    }
    const latitude = parseCoordinate(h.latitude, 90)
    const longitude = parseCoordinate(h.longitude, 180)
    const address = h.address.trim()
    const l = location.value
    // Fields that are equal to the selected place keep its place ID.
    if (l && l.address === address && l.latitude === latitude && l.longitude === longitude) {
      return
    }
    location.value = address && latitude !== null && longitude !== null ? { address, latitude, longitude } : null
  },
  { deep: true },
)
</script>

<template>
  <div class="grid gap-3">
    <p v-if="location && !byHand" class="flex items-start gap-2 text-sm">
      <MapPinIcon class="text-muted-foreground mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <span><span class="sr-only">Selected location: </span>{{ location.address }}</span>
    </p>
    <MapView
      v-if="location && mapConfig && !byHand"
      :config="mapConfig"
      label="Map of the selected place"
      :center="location"
      :zoom="16"
      :markers="[{ id: 'location', latitude: location.latitude, longitude: location.longitude, label: location.address }]"
      class="h-48"
    />
    <template v-if="showSearch">
      <Input
        :id="id"
        v-model="text"
        type="search"
        name="place-search"
        maxlength="255"
        autocomplete="off"
        :placeholder="location ? 'Search for a different place' : 'Search for the name or the address'"
        :aria-invalid="isInvalid('search')"
        :aria-describedby="describedBy"
      />
      <div v-if="state === 'failed'" class="flex flex-wrap items-center justify-between gap-2">
        <p class="text-sm" role="status">The place search does not answer. Enter the location by hand.</p>
        <Button type="button" variant="outline" size="sm" @click="searchAgain">Try again</Button>
      </div>
      <PlaceResults
        :places="places"
        :state="state"
        :retry-after="retryAfter"
        empty="No places found. Change the search, or enter the location by hand."
        @select="select"
      />
      <div class="flex flex-wrap items-center justify-between gap-2">
        <Button v-if="!byHand" type="button" variant="outline" size="sm" @click="hideSearch">Enter the location by hand</Button>
        <PlaceSearchCredit />
      </div>
    </template>
    <template v-if="byHand">
      <div class="grid gap-2">
        <Label :id="`${id}-address-label`" :for="partIds.address">Address</Label>
        <!-- The form label can also target this input. Its name is only Address. -->
        <Input
          :id="partIds.address"
          v-model="hand.address"
          :aria-labelledby="`${id}-address-label`"
          name="address"
          maxlength="255"
          placeholder="Carrer de Sant Carles 4, 08003 Barcelona"
          :aria-invalid="isInvalid('address')"
          :aria-describedby="describedBy"
        />
      </div>
      <div class="grid gap-3 sm:grid-cols-2">
        <div class="grid gap-2">
          <Label :for="partIds.latitude">Latitude</Label>
          <Input
            :id="partIds.latitude"
            v-model="hand.latitude"
            name="latitude"
            inputmode="decimal"
            :aria-invalid="isInvalid('latitude')"
            :aria-describedby="describedBy"
            placeholder="41.3766"
            @blur="centerOnPoint"
          />
        </div>
        <div class="grid gap-2">
          <Label :for="partIds.longitude">Longitude</Label>
          <Input
            :id="partIds.longitude"
            v-model="hand.longitude"
            name="longitude"
            inputmode="decimal"
            :aria-invalid="isInvalid('longitude')"
            :aria-describedby="describedBy"
            placeholder="2.1893"
            @blur="centerOnPoint"
          />
        </div>
      </div>
      <div v-if="canLocate" class="grid justify-items-start gap-2">
        <Button type="button" variant="outline" size="sm" :disabled="locating" @click="useCurrent">
          <LocateFixedIcon aria-hidden="true" />
          {{ locating ? 'Getting the location' : 'Use my current location' }}
        </Button>
        <p v-if="positionFailure" class="text-destructive text-sm" role="alert">{{ positionFailure }}</p>
      </div>
      <template v-if="mapConfig">
        <!-- MapView reads the zoom only at its start. The key starts it again. -->
        <MapView
          :key="mapZoom"
          :config="mapConfig"
          label="Map to set the point"
          :center="mapCenter"
          :zoom="mapZoom"
          :markers="handPoint ? [{ id: 'point', ...handPoint, label: 'The point of the restaurant' }] : []"
          pick
          @pick="pick"
        />
        <p class="text-muted-foreground text-sm">
          Click the map or drag the pin to set the point. You can also type the two numbers.
        </p>
      </template>
      <p v-else class="text-muted-foreground text-sm">
        A map app shows the two numbers of a place. Latitude is from -90 to 90. Longitude is from -180 to 180.
      </p>
      <div v-if="!showSearch">
        <Button type="button" variant="outline" size="sm" @click="backToSearch">Search for the place</Button>
      </div>
    </template>
  </div>
</template>
