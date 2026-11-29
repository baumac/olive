import { createRouter, createWebHistory } from 'vue-router'
import ErrorPage from '@/components/app/ErrorPage.vue'
import { checkSession, signInPath } from '@/composables/useAuth'
import { tellPendingApproval } from '@/lib/approval'
import { kindOfQuery } from '@/lib/reviewKinds'
import { currentUser, pendingApproval, signedIn } from '@/lib/session'
import { safeRedirect } from '@/lib/validation'

declare module 'vue-router' {
  interface RouteMeta {
    // requiresAuth sends a signed out person to the sign in page first.
    requiresAuth?: boolean
    // requiresApproval keeps a user who waits for approval off the page.
    requiresApproval?: boolean
    // guestOnly sends a signed in person to the redirect path.
    guestOnly?: boolean
  }
}

export const router = createRouter({
  history: createWebHistory(),
  // The filters, the sorts, and the kind are in the query. A change of them
  // keeps the position on the page.
  scrollBehavior: (to, from, saved) => saved ?? (to.path === from.path ? false : { top: 0 }),
  routes: [
    { path: '/', component: () => import('@/pages/TablePage.vue') },
    { path: '/restaurants', component: () => import('@/pages/RestaurantsPage.vue') },
    { path: '/recipes', component: () => import('@/pages/RecipesPage.vue') },
    { path: '/pantry', component: () => import('@/pages/PantryPage.vue') },
    { path: '/weeks', component: () => import('@/pages/WeeksPage.vue') },
    { path: '/weeks/:date', component: () => import('@/pages/WeekPage.vue'), props: true },
    { path: '/reviewers/:reviewerId', component: () => import('@/pages/ReviewerPage.vue'), props: true },
    { path: '/lists/:listId', component: () => import('@/pages/ListPage.vue'), props: true },
    { path: '/tags/:name', component: () => import('@/pages/TagPage.vue'), props: true },
    // The journal of the user replaces My reviews. See decision 00006.
    { path: '/my-reviews', redirect: () => (currentUser.value ? `/reviewers/${currentUser.value.id}` : signInPath('/my-reviews')) },
    {
      path: '/reviews/new',
      component: () => import('@/pages/NewReviewPage.vue'),
      props: (route) => ({
        restaurantId: typeof route.query.restaurant === 'string' ? route.query.restaurant : undefined,
        recipeId: typeof route.query.recipe === 'string' ? route.query.recipe : undefined,
        pantryItemId: typeof route.query.pantry_item === 'string' ? route.query.pantry_item : undefined,
        startKind: kindOfQuery(route.query.kind),
      }),
      meta: { requiresAuth: true, requiresApproval: true },
    },
    {
      path: '/restaurants/new',
      component: () => import('@/pages/RestaurantFormPage.vue'),
      meta: { requiresAuth: true, requiresApproval: true },
    },
    { path: '/restaurants/:restaurantId', component: () => import('@/pages/RestaurantPage.vue'), props: true },
    {
      path: '/restaurants/:restaurantId/history',
      component: () => import('@/pages/HistoryPage.vue'),
      props: (route) => ({ kind: 'restaurant', parentId: route.params.restaurantId }),
      meta: { requiresAuth: true, requiresApproval: true },
    },
    {
      path: '/restaurants/:restaurantId/edit',
      component: () => import('@/pages/RestaurantFormPage.vue'),
      props: true,
      meta: { requiresAuth: true, requiresApproval: true },
    },
    {
      path: '/restaurants/:restaurantId/reviews/new',
      component: () => import('@/pages/ReviewFormPage.vue'),
      props: true,
      meta: { requiresAuth: true, requiresApproval: true },
    },
    {
      path: '/restaurants/:restaurantId/reviews/:reviewId',
      component: () => import('@/pages/ReviewPage.vue'),
      props: true,
    },
    {
      path: '/restaurants/:restaurantId/reviews/:reviewId/edit',
      component: () => import('@/pages/ReviewFormPage.vue'),
      props: true,
      meta: { requiresAuth: true, requiresApproval: true },
    },
    {
      path: '/recipes/new',
      component: () => import('@/pages/RecipeFormPage.vue'),
      meta: { requiresAuth: true, requiresApproval: true },
    },
    { path: '/recipes/:recipeId', component: () => import('@/pages/RecipePage.vue'), props: true },
    {
      path: '/recipes/:recipeId/history',
      component: () => import('@/pages/HistoryPage.vue'),
      props: (route) => ({ kind: 'recipe', parentId: route.params.recipeId }),
      meta: { requiresAuth: true, requiresApproval: true },
    },
    {
      path: '/recipes/:recipeId/edit',
      component: () => import('@/pages/RecipeFormPage.vue'),
      props: true,
      meta: { requiresAuth: true, requiresApproval: true },
    },
    {
      path: '/recipes/:recipeId/reviews/new',
      component: () => import('@/pages/ReviewFormPage.vue'),
      props: true,
      meta: { requiresAuth: true, requiresApproval: true },
    },
    { path: '/recipes/:recipeId/reviews/:reviewId', component: () => import('@/pages/ReviewPage.vue'), props: true },
    {
      path: '/recipes/:recipeId/reviews/:reviewId/edit',
      component: () => import('@/pages/ReviewFormPage.vue'),
      props: true,
      meta: { requiresAuth: true, requiresApproval: true },
    },
    {
      path: '/pantry/new',
      component: () => import('@/pages/PantryItemFormPage.vue'),
      meta: { requiresAuth: true, requiresApproval: true },
    },
    { path: '/pantry/:pantryItemId', component: () => import('@/pages/PantryItemPage.vue'), props: true },
    {
      path: '/pantry/:pantryItemId/history',
      component: () => import('@/pages/HistoryPage.vue'),
      props: (route) => ({ kind: 'pantryItem', parentId: route.params.pantryItemId }),
      meta: { requiresAuth: true, requiresApproval: true },
    },
    {
      path: '/pantry/:pantryItemId/edit',
      component: () => import('@/pages/PantryItemFormPage.vue'),
      props: true,
      meta: { requiresAuth: true, requiresApproval: true },
    },
    {
      path: '/pantry/:pantryItemId/reviews/new',
      component: () => import('@/pages/ReviewFormPage.vue'),
      props: true,
      meta: { requiresAuth: true, requiresApproval: true },
    },
    { path: '/pantry/:pantryItemId/reviews/:reviewId', component: () => import('@/pages/ReviewPage.vue'), props: true },
    {
      path: '/pantry/:pantryItemId/reviews/:reviewId/edit',
      component: () => import('@/pages/ReviewFormPage.vue'),
      props: true,
      meta: { requiresAuth: true, requiresApproval: true },
    },
    { path: '/sign-in', component: () => import('@/pages/SignInPage.vue'), meta: { guestOnly: true } },
    { path: '/sign-up', component: () => import('@/pages/SignUpPage.vue'), meta: { guestOnly: true } },
    { path: '/confirm-email', component: () => import('@/pages/ConfirmEmailPage.vue') },
    { path: '/forgot-password', component: () => import('@/pages/ForgotPasswordPage.vue'), meta: { guestOnly: true } },
    { path: '/reset-password', component: () => import('@/pages/ResetPasswordPage.vue') },
    { path: '/account', component: () => import('@/pages/AccountPage.vue'), meta: { requiresAuth: true } },
    { path: '/:pathMatch(.*)*', component: ErrorPage, props: { status: 404 } },
  ],
})

router.beforeEach(async (to, from) => {
  if (to.meta.requiresAuth && !signedIn.value) {
    return signInPath(to.fullPath)
  }
  if (to.meta.requiresApproval && pendingApproval.value) {
    const firstLoad = from.matched.length === 0
    // The stored user of a first load can be from before the approval.
    if (firstLoad) {
      await checkSession()
      if (!signedIn.value) {
        return signInPath(to.fullPath)
      }
    }
    if (tellPendingApproval()) {
      // A link on a page stays on the page. A first load has no page.
      return firstLoad ? '/' : false
    }
  }
  if (to.meta.guestOnly && signedIn.value) {
    return safeRedirect(to.query.redirect)
  }
  return true
})
