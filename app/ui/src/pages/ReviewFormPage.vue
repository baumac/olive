<script setup lang="ts">
import { CircleAlertIcon, XIcon } from 'lucide-vue-next'
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { toast } from 'vue-sonner'
import ErrorPage from '@/components/app/ErrorPage.vue'
import ReviewPhotos from '@/components/app/ReviewPhotos.vue'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { FormControl, FormDescription, FormItem, FormLabel, FormMessage } from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import { PhotoUpload } from '@/components/ui/photo-upload'
import { RatingInput } from '@/components/ui/rating-input'
import { Skeleton } from '@/components/ui/skeleton'
import { Textarea } from '@/components/ui/textarea'
import { noteReviewDate } from '@/composables/useDigest'
import { usePageTitle } from '@/composables/usePageTitle'
import { apiFailure, fieldErrors, notApprovedText, writeLimitText } from '@/lib/api'
import { clearDraft, saveDraft, takeDraft } from '@/lib/drafts'
import { addPhoto, keepPendingPhotos, takePendingPhotos } from '@/lib/photos'
import { formatDay, formatScore, localDay, parseDay } from '@/lib/format'
import { type AnyReview, type Parent, type ReviewKind, kinds, scoreOf, subjectKindOf } from '@/lib/reviewKinds'
import { overallOf } from '@/lib/reviews'
import { currentUser } from '@/lib/session'
import { checkLongText, checkName, checkReviewDay, firstReviewDay, maxPhotos } from '@/lib/validation'

// The route gives a restaurantId, a recipeId, or a pantryItemId.
// NewReviewPage embeds the form with its own draft key. See decision 00005.
const props = defineProps<{
  restaurantId?: string
  recipeId?: string
  pantryItemId?: string
  reviewId?: string
  embedded?: boolean
  draftName?: string
}>()
// busyRetryAfter is the longest Retry-After in seconds of a busy server.
const busyRetryAfter = 10
const router = useRouter()

const kind = kinds[subjectKindOf(props)]
const parentId = (props.pantryItemId ?? props.recipeId ?? props.restaurantId)!
const scoreFields = kind.scoreFields

const editing = computed(() => props.reviewId !== undefined)
if (!props.embedded) {
  usePageTitle(() => (editing.value ? 'Edit review' : `Add a ${kind.occasion}`))
}

interface Fields {
  date: string
  scores: Record<string, number | null>
  title: string
  feedback: string
}

const restaurant = ref<Parent | null>(null)
// today is the local date of the browser. The API allows it in each time
// zone. A form that stays open after midnight gets the new date.
const today = ref(localDay())
const fields = ref<Fields>({
  date: today.value,
  scores: Object.fromEntries(scoreFields.map((f) => [f.name, null])),
  title: '',
  feedback: '',
})
const errors = ref<Record<string, string>>({})
const alert = ref<{ title: string; description: string } | null>(null)
const saving = ref(false)
const loading = ref(true)
const failed = ref<{ status: number | null } | null>(null)

// saved is the review in the edit mode. Its photos change at once.
const saved = ref<AnyReview | null>(null)
// queued has the photos of a new review. They upload after the create.
const queued = ref<{ file: File; alt: string; url: string }[]>([])
const uploading = ref(false)
const uploadError = ref('')
const upload = ref<InstanceType<typeof PhotoUpload> | null>(null)
const photoCount = computed(() => (saved.value?.photos.length ?? 0) + queued.value.length)

const overall = computed(() => overallOf(fields.value.scores, scoreFields))

// A restaurant draft keeps its old key. The drafts of other kinds have the
// kind.
const draftPrefixes: Record<ReviewKind, string> = { restaurant: 'review', recipe: 'recipe-review', pantryItem: 'pantry-item-review' }
const draftKey = computed(() => props.draftName ?? `${draftPrefixes[kind.kind]}:${parentId}:${props.reviewId ?? 'new'}`)
const titlePlaceholders: Record<ReviewKind, string> = {
  restaurant: 'Best carbonara in town',
  recipe: 'A quick weekend breakfast',
  pantryItem: 'A light white for a warm evening',
}
const restaurantPath = computed(() => `${kind.path}/${parentId}`)

onMounted(async () => {
  try {
    restaurant.value = await kind.getParent(parentId)
    if (props.reviewId) {
      const review = await kind.getReview(parentId, props.reviewId)
      if (review.creator.id !== currentUser.value?.id) {
        failed.value = { status: 403 }
        return
      }
      saved.value = review
      for (const f of scoreFields) {
        fields.value.scores[f.name] = scoreOf(review, f)
      }
      fields.value.date = review.date
      fields.value.title = review.title
      fields.value.feedback = review.feedback ?? ''
    }
    if (!props.reviewId) {
      for (const p of takePendingPhotos(draftKey.value)) {
        queued.value.push({ ...p, url: URL.createObjectURL(p.file) })
      }
    }
    const draft = takeDraft<Fields>(draftKey.value)
    if (draft) {
      // A draft from before a score field has no value for it. The loaded
      // score then stays.
      const scores = { ...fields.value.scores }
      for (const s of scoreFields) {
        scores[s.name] = draft.scores?.[s.name] ?? scores[s.name] ?? null
      }
      fields.value = { date: draft.date ?? fields.value.date, title: draft.title, feedback: draft.feedback, scores }
    }
  } catch (error) {
    failed.value = { status: (await apiFailure(error)).status }
  } finally {
    loading.value = false
  }
})

// yesterday follows today. It moves on in a form that is open past midnight.
const yesterday = computed(() => {
  const d = parseDay(today.value) ?? new Date()
  d.setDate(d.getDate() - 1)
  return localDay(d)
})
const dateInput = ref<InstanceType<typeof Input> | null>(null)

function pickDate() {
  const el = (dateInput.value?.$el as HTMLInputElement | undefined) ?? null
  el?.focus()
  try {
    el?.showPicker?.()
  } catch {
    // A browser without showPicker keeps the focus on the field.
  }
}

// saveDraftNow keeps the fields and the queued photos before NewReviewPage
// changes the subject.
function saveDraftNow() {
  saveDraft(draftKey.value, fields.value)
  keepPendingPhotos(draftKey.value, queued.value.map(({ file, alt }) => ({ file, alt })))
}
defineExpose({ saveDraftNow })

function validate(): boolean {
  const next: Record<string, string> = {}
  today.value = localDay()
  next.date = checkReviewDay(fields.value.date, today.value)
  for (const s of scoreFields) {
    if (fields.value.scores[s.name] == null) {
      next[s.name] = `Select a ${s.label.toLowerCase()} score.`
    }
  }
  next.title = checkName(fields.value.title, 'Enter a title with at least one character that is not a space.')
  next.feedback = checkLongText(fields.value.feedback)
  errors.value = next
  const order = ['date', ...scoreFields.map((s) => s.name), 'title', 'feedback']
  const first = order.find((k) => next[k])
  if (first) {
    focusField(`review-${first}`)
  }
  return !first
}

// focusField focuses the field, or the selected or first radio of a
// rating group.
function focusField(id: string) {
  const el = document.getElementById(id)
  const target = el?.matches('input, textarea, button')
    ? el
    : el?.querySelector<HTMLElement>('[data-state=checked], button')
  target?.focus()
}

// validate runs first. Each score then has a value.
function scoreValues(): Record<string, number> {
  return Object.fromEntries(scoreFields.map((f) => [f.name, fields.value.scores[f.name] as number]))
}

async function addSelected(file: File, alt: string) {
  uploadError.value = ''
  if (!saved.value) {
    queued.value.push({ file, alt, url: URL.createObjectURL(file) })
    upload.value?.reset()
    return
  }
  uploading.value = true
  try {
    const { photo, altSaved } = await addPhoto(parentId, saved.value.id, file, alt, kind.kind)
    saved.value.photos = [...saved.value.photos, photo]
    upload.value?.reset()
    if (altSaved) {
      toast.success('Photo added')
    } else {
      toast.error('Description not saved', { description: 'The photo is added. Open it and add the description again.' })
    }
  } catch (error) {
    uploadError.value = await uploadFailure(error)
  } finally {
    uploading.value = false
  }
}

async function uploadFailure(error: unknown): Promise<string> {
  const { status, problem, retryAfter } = await apiFailure(error)
  const code = problem?.code
  if (code === 'photo_limit') {
    return `A review can have at most ${maxPhotos} photos.`
  }
  if (code === 'not_approved') {
    return notApprovedText
  }
  if (code === 'not_creator') {
    return 'Only the person who wrote the review can add photos.'
  }
  if (status === 413 || status === 415 || status === 422) {
    return problem?.detail ?? 'Select a JPEG, PNG, or WebP image of at most 10 MB.'
  }
  // The rate limit of the user can wait up to one hour.
  if (status === 429 && retryAfter !== null && retryAfter <= busyRetryAfter) {
    return 'Many photos are uploading now. Try again in a few seconds.'
  }
  if (status === 429) {
    return 'You added many photos in a short time. Try again later.'
  }
  return status === 401 ? 'Sign in again, then try again.' : 'Photo not added. Try again in a moment.'
}

function unqueue(index: number) {
  const [photo] = queued.value.splice(index, 1)
  if (photo) {
    URL.revokeObjectURL(photo.url)
  }
}

onBeforeUnmount(() => queued.value.forEach((p) => URL.revokeObjectURL(p.url)))

// uploadQueued adds the photos of a new review. It tries each photo and
// returns false if one failed. The failed photos then are not on the review.
async function uploadQueued(reviewId: string): Promise<boolean> {
  const failures: string[] = []
  let altFailures = 0
  for (const photo of [...queued.value]) {
    try {
      const { altSaved } = await addPhoto(parentId, reviewId, photo.file, photo.alt, kind.kind)
      altFailures += altSaved ? 0 : 1
    } catch (error) {
      failures.push(await uploadFailure(error))
    }
    unqueue(queued.value.indexOf(photo))
  }
  if (failures.length) {
    const title = failures.length === 1 ? '1 photo not added' : `${failures.length} photos not added`
    toast.error(title, { description: `${[...new Set(failures)].join(' ')} Add the photos again on this page.` })
  }
  if (altFailures) {
    toast.error('Description not saved', { description: 'Open the photo and add the description again.' })
  }
  return failures.length === 0 && altFailures === 0
}

async function submit() {
  alert.value = null
  if (!validate()) {
    return
  }
  saving.value = true
  saveDraft(draftKey.value, fields.value)
  const { date, title, feedback } = fields.value
  try {
    const result = props.reviewId
      ? await kind.updateReview(parentId, props.reviewId, { date, scores: scoreValues(), title, feedback: feedback || null })
      : await kind.createReview(parentId, { date, scores: scoreValues(), title, feedback: feedback || undefined })
    clearDraft(draftKey.value)
    noteReviewDate(result.date)
    toast.success('Review saved', { description: result.title })
    if (!(await uploadQueued(result.id))) {
      // The edit page shows the saved review. The person can add the photo again.
      void router.push(`${restaurantPath.value}/reviews/${result.id}/edit`)
      return
    }
    void router.push(restaurantPath.value)
  } catch (error) {
    const { status, problem } = await apiFailure(error)
    const code = problem?.code
    // A 401 opens the sign in page. The draft then waits for the return.
    // After a 429, the draft waits for the end of the rate limit.
    if (status !== 401 && status !== 429) {
      clearDraft(draftKey.value)
    } else if (queued.value.length) {
      keepPendingPhotos(draftKey.value, queued.value.map(({ file, alt }) => ({ file, alt })))
    }
    if (status === 422) {
      errors.value = fieldErrors(problem)
    } else if (code === 'not_approved') {
      alert.value = { title: 'Your account waits for approval', description: notApprovedText }
    } else if (status === 403) {
      alert.value = { title: 'You cannot change this review', description: 'Only the person who wrote it can change it.' }
    } else if (status === 404) {
      alert.value = { title: 'This review no longer exists', description: `It or its ${kind.noun} was deleted.` }
    } else if (status === 429) {
      alert.value = { title: 'Review not saved', description: writeLimitText }
    } else if (status !== 401) {
      alert.value = { title: 'Review not saved', description: 'Check your connection and try again in a moment.' }
    }
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <ErrorPage v-if="failed" :status="failed.status" @retry="router.go(0)" />
  <component
    :is="embedded ? 'div' : 'main'"
    v-else
    :id="embedded ? undefined : 'main'"
    :class="embedded ? 'flex flex-col gap-6' : 'mx-auto flex max-w-2xl flex-col gap-6 px-4 py-8 sm:px-6'"
  >
    <div v-if="!embedded" class="flex flex-col gap-1">
      <h1 class="font-serif text-[34px] leading-10 font-semibold">{{ editing ? 'Edit review' : `Add a ${kind.occasion}` }}</h1>
      <p v-if="restaurant" class="text-muted-foreground text-xl">
        <RouterLink :to="restaurantPath" class="hover:underline">{{ restaurant.name }}</RouterLink>
      </p>
    </div>
    <div v-if="loading" aria-busy="true" aria-label="Loading review" class="grid gap-4">
      <Skeleton class="h-9 w-48" /><Skeleton class="h-16" /><Skeleton class="h-9" /><Skeleton class="h-24" />
    </div>
    <form v-else id="review-form" class="grid gap-6" novalidate @submit.prevent="submit">
      <Alert v-if="alert" variant="destructive">
        <CircleAlertIcon aria-hidden="true" />
        <AlertTitle>{{ alert.title }}</AlertTitle>
        <AlertDescription>{{ alert.description }}</AlertDescription>
      </Alert>

      <FormItem id="review-date" :error="errors.date">
        <FormLabel>{{ kind.dateLabel }}</FormLabel>
        <div class="flex flex-wrap items-center gap-2">
          <div role="group" aria-label="Quick dates" class="flex flex-wrap gap-2">
            <Button type="button" variant="outline" size="sm" :aria-pressed="fields.date === today" :class="fields.date === today && 'bg-accent text-accent-foreground border-primary'" @click="today = localDay(); fields.date = today">Today</Button>
            <Button type="button" variant="outline" size="sm" :aria-pressed="fields.date === yesterday" :class="fields.date === yesterday && 'bg-accent text-accent-foreground border-primary'" @click="today = localDay(); fields.date = yesterday">Yesterday</Button>
            <Button type="button" variant="outline" size="sm" @click="pickDate">Pick a date</Button>
          </div>
          <FormControl>
            <Input ref="dateInput" v-model="fields.date" type="date" name="date" required :min="firstReviewDay" :max="today" class="w-fit" @focus="today = localDay()" />
          </FormControl>
        </div>
        <p class="text-muted-foreground text-[13px]" aria-hidden="true">{{ kind.dateLabel }} {{ formatDay(fields.date) }}</p>
        <FormMessage />
      </FormItem>

      <div class="grid gap-4">
        <div v-for="s in scoreFields" :key="s.name" class="grid gap-2">
          <span :class="['text-sm font-medium', errors[s.name] && 'text-destructive']" aria-hidden="true">{{ s.label }}</span>
          <RatingInput
            :id="`review-${s.name}`"
            v-model="fields.scores[s.name]"
            :max="s.max"
            :label="s.label"
            :description="s.description"
            :lowest="s.lowest"
            :highest="s.highest"
            :invalid="!!errors[s.name]"
            :described-by="errors[s.name] ? `review-${s.name}-message` : undefined"
          />
          <p v-if="errors[s.name]" :id="`review-${s.name}-message`" class="text-destructive text-sm">
            {{ errors[s.name] }}
          </p>
        </div>
        <p class="flex items-baseline gap-2 border-t pt-4" role="status">
          <span class="text-sm font-medium">Overall</span>
          <span v-if="overall !== null" class="score-numerals text-3xl font-semibold">{{ formatScore(overall) }}</span>
          <span v-else class="text-muted-foreground text-sm">It shows after you select each score.</span>
        </p>
      </div>

      <h2 class="font-serif text-[22px] leading-7 font-semibold">In a few words</h2>
      <FormItem id="review-title" :error="errors.title">
        <FormLabel>Title</FormLabel>
        <FormControl>
          <Input
            v-model="fields.title"
            name="title"
            maxlength="255"
            required
            :placeholder="titlePlaceholders[kind.kind]"
          />
        </FormControl>
        <FormMessage />
      </FormItem>
      <FormItem id="review-feedback" :error="errors.feedback" description>
        <FormLabel>Feedback</FormLabel>
        <FormControl>
          <Textarea v-model="fields.feedback" name="feedback" maxlength="10000" rows="6" />
        </FormControl>
        <FormDescription>Optional. What did you like, and what not?</FormDescription>
        <FormMessage />
      </FormItem>
    </form>
    <section v-if="!loading" class="grid gap-4 border-t pt-6" aria-labelledby="review-photos-title">
      <div class="grid gap-1">
        <h2 id="review-photos-title" class="font-serif text-[22px] leading-7 font-semibold">Photos</h2>
        <p class="text-muted-foreground text-sm">
          {{ saved ? `Optional. Up to ${maxPhotos} photos. Each photo is added at once.` : `Optional. Up to ${maxPhotos} photos. They are added when you save the review.` }}
        </p>
      </div>
      <ReviewPhotos v-if="saved" :review="saved" editable @change="saved.photos = $event" />
      <ul v-if="queued.length" class="grid grid-cols-3 gap-2 sm:grid-cols-5" aria-label="Photos to add">
        <li v-for="(photo, i) in queued" :key="photo.url" class="relative">
          <img :src="photo.url" :alt="photo.alt || `Photo ${i + 1} to add`" class="bg-muted aspect-square w-full rounded-md object-cover">
          <Button
            type="button"
            variant="outline"
            size="icon"
            class="absolute top-1 right-1 size-7"
            :aria-label="`Remove photo ${i + 1}`"
            @click="unqueue(i)"
          >
            <XIcon aria-hidden="true" />
          </Button>
        </li>
      </ul>
      <PhotoUpload
        v-if="photoCount < maxPhotos"
        ref="upload"
        :action-label="saved ? 'Upload photo' : 'Add to review'"
        :busy="uploading"
        :error="uploadError"
        @add="addSelected"
      />
      <p v-else class="text-muted-foreground text-sm">This review has {{ maxPhotos }} photos. Delete one to add another.</p>
    </section>
    <!-- The buttons are after the photos. The form attribute joins them to the form. -->
    <div v-if="!loading" class="flex flex-wrap gap-2 border-t pt-6">
      <Button type="submit" form="review-form" :disabled="saving || uploading">{{ saving ? 'Saving…' : 'Save review' }}</Button>
      <Button variant="outline" as-child><RouterLink :to="embedded ? '/' : restaurantPath">Cancel</RouterLink></Button>
    </div>
  </component>
</template>
