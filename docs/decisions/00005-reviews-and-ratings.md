---
description: A review is one visit to a restaurant or one cook of a recipe. It has a date, four scores, a title, feedback, and photos. The main score is the food of a restaurant and the taste of a recipe or a pantry item. The UI shows it first and sorts by it. The rating of a subject counts each reviewer one time, and the sorts use this rating. The UI adds a review from each screen and shows the reviews of a subject as a timeline of visits or cooks.
status: implemented
---

# Motivation
[motivation]: #motivation

Decision 00000 wants to remember and share all food experiences.
A second dinner at a restaurant or a second cook of a recipe is a new experience.
Each one then gets its own review with its own date, so the old scores and text stay.

A reader compares reviews faster with one value than with four scores.
The quality of the food is the most important value for the users. They use the other scores to filter.

The group is small. A restaurant has 1 to 5 reviews.
The default order must be the order of the large values on the cards.
A person who visits a restaurant often must not move its rating more than a person who visits one time.

Expected outcome:
- a user writes many reviews of one restaurant or recipe, one for each visit or cook
- each review has the date of the visit or the cook, and the lists sort by it
- `rating` of a subject counts each reviewer one time. `review_count` counts each review.
- the main score is the large value of each card, and the default sort is its order
- each score is a filter of the lists of subjects
- the sorts and the filters of the scores read one page of an index

# Scope
[scope]: #scope

In scope:
- the scores of each kind
- the `date` of a review and its rules
- the review operations, their sorts, their filters, and their search
- `rating`, `review_count`, and `own_review_count` of a subject
- the score filters and the main score sort of `listRestaurants`, `listRecipes`, and `listPantryItems`
- the ratings tables with their triggers and indexes
- the review form, the review card, and the review page of the UI

Out of scope:
- the photos of a review. Decision 00007 has them.
- the reviewer pages and the reviewer averages. Decision 00006 has them.
- an overall score
- tags on reviews
- a count of the visits of one user, such as "You visited 3 times"
- a `reviewer_count` property in the responses
- sorts of the subjects by the other scores, such as `service`
- a maximum in the score filters of the UI
- a minimum number of reviews for the main score sort
- replies, comments, and likes on reviews. Decision 00000 puts social features out of scope.

# Guide-level explanation
[guide-level-explanation]: #guide-level-explanation

## The scores

Each score is an integer from 1 to 10.

| Kind | Score | Question |
|---|---|---|
| restaurant | `space` | decoration, comfort, atmosphere, cleanliness, and kitchen setup |
| restaurant | `service` | professionalism, speed, friendliness, and attentiveness of the staff |
| restaurant | `food` | presentation, flavor, ingredient quality, and culinary execution |
| restaurant | `price` | value for money. A high score is good. |
| recipe | `taste` | how good is the result? |
| recipe | `ease` | how easy is it to make? A high score is easy. |
| recipe | `instructions` | are the steps clear, and do the times and amounts work? |
| recipe | `value` | is the result worth the cost of the ingredients and the time? |
| pantry item | `taste` | how good is the flavor? |
| pantry item | `aroma` | how good is the smell? |
| pantry item | `texture` | how good is the feel in the mouth? |
| pantry item | `value` | is it worth its price? A high score is good. |

A review of a pantry item is a tasting. See decision 00012.

The **main score** tells how good the food is. It is `food` for a restaurant, and `taste` for a recipe or a pantry item.
The API has no property with the name "main score". Clients read `food` or `taste`.

## A review

```json
{
  "id": "r1b8c5e2g9i6k3m",
  "restaurant": "k3x9m2p7q1w8z4a",
  "restaurant_name": "Luigi's Trattoria",
  "date": "2026-11-14",
  "space": 7, "service": 9, "food": 8, "price": 6,
  "title": "Great food, a bit expensive",
  "feedback": "Friendly staff and great pasta",
  "creator": { "id": "u5n1c8r3t6y0b2e", "name": "Ana" },
  "photos": [],
  "created": "2026-11-14T21:02:11.120Z",
  "updated": "2026-11-14T21:02:11.120Z"
}
```

- `title` is a `Title` of 1 to 255 characters. `feedback` is an optional `LongText`.
- `restaurant_name` or `recipe_name` is the current name of the subject. A list of reviews from many subjects then shows the subject without more requests.
- a recipe review has `recipe`, `recipe_name`, and the recipe scores
- `created` is the time that the user wrote the review. `date` is the day of the visit or the cook.

## The date

- `date` has the form `YYYY-MM-DD`. It has no time and no time zone.
- a create needs it. A patch can change it.
- the date must exist. `2026-02-30` gets `422`.
- the date must be `1900-01-01` or later. It must not be after the current date in UTC+14, the latest time zone. A user anywhere can then use the local date of today.
- the UI shows "Visited on 14 Nov 2026", "Cooked on 14 Nov 2026", or "Tasted on 14 Nov 2026"

## Operations

| Path | Operations |
|---|---|
| `/restaurants/{restaurantId}/reviews` | `createRestaurantReview`, `listRestaurantReviews` |
| `/restaurants/{restaurantId}/reviews/{reviewId}` | `getRestaurantReview`, `updateRestaurantReview`, `deleteRestaurantReview` |
| `/restaurant-reviews` | `listAllRestaurantReviews` |
| `/recipes/{recipeId}/reviews` | `createRecipeReview`, `listRecipeReviews` |
| `/recipes/{recipeId}/reviews/{reviewId}` | `getRecipeReview`, `updateRecipeReview`, `deleteRecipeReview` |
| `/recipe-reviews` | `listAllRecipeReviews` |

- a user can write many reviews of one subject. A create never gets `409`.
- only the creator of a review changes or deletes it. Other users get `403` with `not_creator`.
- the scores, `title`, `feedback`, and `date` can change
- a review of a different subject than the path gets `404`. An unknown subject in the path gets `404`, also for the list.
- the lists have the sorts of the scores, `relevance`, `title`, `date`, `created`, and `updated`. The default is `-date`. Reviews of one day sort by `created`.
- the lists have the filters of the scores, `date`, `created`, `updated`, and `creator`. The lists of all reviews also have `restaurant` or `recipe` with `eq` and `in`.
- the `date` filter has the keys `lt`, `lte`, `eq`, `gte`, and `gt`. Each value is a date in the form `YYYY-MM-DD` that exists. Any date is valid, also a date after today.
- the `date` filter compares the text of `date`. The form `YYYY-MM-DD` sorts like the dates. It uses the index `date, created, id`. See decision 00013.
- the search looks in `title` 10, the name of the subject 2, and `feedback` 1
- decision 00006 has the reviews of one reviewer

## The rating of a subject

The rating first gets the average of each reviewer. It then gets the average of these values.

Ana visits Luigi's four times, and each review has the food 10. Ben visits one time and gives 6.

```
Ana:    (10 + 10 + 10 + 10) / 4 = 10
Ben:    6 / 1                   = 6
rating.food  = (10 + 6) / 2     = 8.0
review_count = 5
```

- each score of `rating` uses the same rule
- the API rounds each value to one decimal
- `rating` is `null` for a subject without reviews
- `review_count` counts each review. `own_review_count` counts the reviews of the user of the token. It is 0 without a token.
- a new, changed, or deleted review changes the rating at once

## The main score sort and the score filters

`sort=-food` of `listRestaurants` sorts by `rating.food`, the value that the card shows.
`sort=-taste` of `listRecipes` and `listPantryItems` sorts by `rating.taste`.
Two equal values sort by the number of reviewers. More reviewers come first.

| Restaurant | Reviews | `rating.food` | Reviewers | Place in `-food` |
|---|---|---|---|---|
| A | Ana 10, Ben 10 | 10.0 | 2 | 1 |
| B | Ana 10 | 10.0 | 1 | 2 |
| C | Ana 9, Ben 9, Cleo 9 | 9.0 | 3 | 3 |
| D | Ana 10 four times, Ben 6 | 8.0 | 2 | 4 |
| E | none | none | 0 | last |

- `sort=food` is the reverse order. Subjects without reviews are last in both directions.
- sort properties after the main score, such as `name` in `food,name`, do not change the order
- one review of 10 is above many reviews of 9. The group accepts this. The card shows the number of reviews next to the value.
- the lists of subjects have a filter for each score of the kind, such as `service[gte]=7`. It compares the rounded value of `rating`.
- a subject without reviews matches no score filter
- the filter `price` of `listRestaurants` compares the value score. The filter `price_level` compares the price level of decision 00004.
- the default sort of the API stays `-created`

## The UI

- the main score is the large value of a card, a stamp, a pin, an entry, and a page. Decision 00009 has the display.
- the lists of subjects have the filters "Food" or "Taste" and the other three scores. Each has the minimums 9, 8, 7, 6, and 5.
- the lists of subjects have the sort "Best food" or "Best taste". It is the default without a preferred location and without a search text.
- the restaurant page always has "Add a visit". The recipe page always has "Add a cook". Each opens a new review of the subject.
- "Add review" of the navigation opens `/reviews/new`, a new review without a subject. The form starts with "What did you have?" and the choices "I ate out", "I cooked", and "I tasted". `?kind=recipes` starts with "I cooked", and `?kind=pantry` starts with "I tasted".
- the restaurant or recipe field searches the existing subjects. With a preferred location, the nearest restaurants come first. See decision 00008.
- "Add a new restaurant" or "Add a new recipe" below the field saves a draft of the review, then opens the form of decision 00004. After the save, the UI goes back to `/reviews/new` with the new subject and restores the draft.
- when the place or the source already has a subject, the form of decision 00004 links "Review this restaurant" or "Review this recipe". "Cancel" also goes back to `/reviews/new`.
- "Change" and a switch of the kind keep the fields and the photos of the review in the draft of the kind
- the date has "Today", "Yesterday", and "Pick a date". The line below shows "Visited on 22 Nov 2026" or "Cooked on 22 Nov 2026". The form starts with the local date of today and allows no later date.
- the form has the main score first. Each score has ten buttons, so one click selects it.
- the title and the feedback are the last fields, under "In a few words". The photos section follows the form. See decision 00007.
- an entry of the table or the journal shows the main score, the title, the reviewer, and the date. Decision 00009 has the entries.
- the review page starts with the first photo. Then it shows the subject, the title, the reviewer, the date, the score block, the feedback, the photos, the subject, and more reviews of the same reviewer.
- the review page shows the date and "Written" with the time of `created`
- the restaurant page lists its reviews under "Every visit". The recipe page lists them under "Every cook".
- each item of this timeline has the date, the title, the main score, two lines of the feedback, and the reviewer. The own reviews show "You".
- the sort control has "Newest visit" or "Newest cook" and "Best food" or "Best taste". A link can also select the oldest and the written orders.
- "Best food" sends `-food,-date`. The newest of the reviews with equal scores is then first.
- the UI ignores the `overall` filter and the `overall` sort of an old link
- `lib/reviewKinds.ts` has the score fields, the labels, and the API calls of each kind. The first score field is the main score.
- `lib/scoreFilters.ts` has the score filters and the main score sort of all lists

# Implementation Details
[implementation-details]: #implementation-details

## Collections

| Collection | Fields |
|---|---|
| `reviews` | `restaurant`, `creator`, `date`, `space`, `service`, `food`, `price`, `title`, `feedback`, `created`, `updated` |
| `recipe_reviews` | `recipe`, `creator`, `date`, `taste`, `ease`, `instructions`, `value`, `title`, `feedback`, `created`, `updated` |

- the parent relation is required and has no cascade. A delete of a subject deletes the reviews itself. See decision 00004.
- `creator` is required and cascades. A deleted user takes the reviews.
- the score fields are required numbers from 1 to 10
- `date` is a required text field with the pattern `^\d{4}-\d{2}-\d{2}$`
- `idx_reviews_restaurant_creator` and `idx_recipe_reviews_recipe_creator` are not unique. They serve the own reviews and the rating triggers.
- the `date` sort has indexes on `(parent, date, created, id)`, `(creator, date, created, id)`, and `(date, created, id)`
- each create, update, and delete runs in one transaction with a read of the parent. See decision 00002.

## The date check

- `ReviewDate` has the format `review-date`, not `format: date`. The TypeScript generator would change `format: date` to a `Date` in UTC.
- `checkReviewDate` of `reviewdate.go` checks the format for both kinds. The response validation does not check it.
- `reviewDateGuard` checks `date` on each save through the PocketBase API. A save in the dashboard gets the same check.
- `parseDay` of `format.ts` reads the date as a local date. `new Date('2026-11-14')` is midnight UTC, which is the day before west of UTC.
- the form gets the local date again on each focus of the date input and on each submit

## The ratings tables

```sql
CREATE TABLE restaurant_ratings (
  restaurant TEXT PRIMARY KEY NOT NULL,
  reviewers INTEGER NOT NULL DEFAULT 0,
  review_count INTEGER NOT NULL DEFAULT 0,
  space REAL,
  service REAL,
  food REAL,
  price REAL,
  unrated INTEGER AS (food IS NULL),
  rated INTEGER AS (food IS NOT NULL),
  food_or_0 REAL AS (COALESCE(food, 0))
) WITHOUT ROWID;
CREATE INDEX idx_restaurant_ratings_food_asc ON restaurant_ratings (unrated, food_or_0, reviewers, restaurant);
CREATE INDEX idx_restaurant_ratings_food_desc ON restaurant_ratings (rated, food_or_0, reviewers, restaurant);
```

- `recipe_ratings` and `pantry_item_ratings` have the same columns with their subject, their scores, and `taste` as the main score
- the tables are not PocketBase collections. A save of a record cannot write an old average over a new one.
- each subject has one row. A subject without reviews has NULL values and the counts 0, so the inner join of a list keeps it.
- a subject has all averages or none, so the main score also tells whether it has reviews
- SQLite triggers write all values of a row in one statement. The inner query groups the reviews of one subject by `creator`:

```sql
SELECT COUNT(*), COALESCE(SUM(reviewer_reviews), 0),
  ROUND(AVG(space), 1), ROUND(AVG(service), 1), ROUND(AVG(food), 1), ROUND(AVG(price), 1)
FROM (
  SELECT COUNT(*) AS reviewer_reviews, AVG(space) AS space, AVG(service) AS service, AVG(food) AS food, AVG(price) AS price
  FROM reviews WHERE reviews.restaurant = ? GROUP BY creator
)
```

| Record change | Table change |
|---|---|
| a subject is made | insert its row |
| a subject is deleted | delete its row |
| a review is made or deleted | compute the row of its subject again |
| the scores, the subject, or the creator of a review change | compute the rows of the new and the old subject again |

- the triggers compute from the reviews. They do not add to or subtract from a stored value, so the value cannot drift.
- the triggers run for all writes: the Public API, the dashboard, cascade deletes, and plain SQL
- `ratingsQuery` reads the stored rating of each subject of a page by the primary key. It reads no reviews.
- `1797552000_main_scores.go` makes the tables, the triggers, and the indexes of all kinds from `mainScores`. It copies the averages of the old overall tables and drops the overall.
- `guardReviewScores` of `reviewschema.go` refuses a dashboard change that removes a score field. The dashboard then shows the cause, not the SQLite error.

## The main score sort

- `-food` sorts by `rated DESC, food_or_0 DESC, reviewers DESC, restaurant DESC`. `food` sorts by `unrated, food_or_0, reviewers, restaurant`.
- all keys have one direction, so the cursor condition is one row value comparison
- SQLite uses an index on columns for a row value range, not an index on expressions. The sort keys are then generated columns.
- the subject key is unique, so `parseSort` adds no `id` key. SQLite sorts no rows.
- the list joins the ratings table with an inner join. SQLite then reads it first, in the order of the index.
- the sort key is the rounded value. Reviewer averages of 8.04 and 7.96 both give 8.0, and the number of reviewers decides.
- `mainScoreSort` of `ratings.go` has the keys. `MainScore` of the `subjects` package has the name of the score.
- `averageFilters` joins the ratings table one time for all score filters and the main score sort
- the score filters have no index. SQLite reads the rows in the order of the sort.
- the reviews have indexes on `(parent, food, date, created, id)`, `(creator, food, date, created, id)`, and `(food, date, created, id)`, or with `taste`
- these indexes serve `-food,-date`. All keys have one direction, so the row value comparison of a cursor is a range of the index.
- the main score filter of reviews uses these indexes only when the sort starts with the main score. `scoreFilter` compares `+reviews.food` for the other sorts. SQLite then reads the index of the sort and stops after one page.

## Migrations and the derived columns

- SQLite refuses to drop a column that a trigger or a generated column uses
- a migration that drops a score column must first drop the rating triggers and the indexes of the score. It makes them again afterwards.
- it also drops the score column of the ratings table. For the main score, it makes the ratings table again, because `rated`, `unrated`, and the `_or_0` column use it.
- PocketBase drops and adds the column of a relation field when its maximum changes from one to more. This also applies to the parent relation of reviews.
- `subjectKind` of `migrations/subjects.go` has the list of scores. The SQL of the rating comes from it.

# Alternatives
[alternatives]: #alternatives

| Alternative | Result |
|---|---|
| One review for each user and subject | Removed. A second visit had to change the old review, and its scores, text, and date were lost. |
| One review with a list of dated visits | Not selected. Each visit has its own scores, text, and photos. |
| A `cleanliness` score | Removed. `space` covers cleanliness, so it was scored two times. |
| Review kinds with a `kind` and a single `rating` | Removed. One kind is simpler for clients, filters, and sorts. |
| Tags on reviews | Removed. They repeated the tags of the subject. |
| A rating that counts each review | Removed. A person who visits often moved the value more. |
| An `overall` score, the average of the four scores | Removed. The food is the most important value for the users. The filters of the other scores replace it. |
| A sort for each score of a subject | Not selected. The users filter by the other scores. |
| A Bayesian average for the rating sort | Removed. With 1 to 5 reviews it mostly counted the reviews, so a 9.0 came above a 10.0 without a reason on the page. |
| A minimum number of reviewers | Not selected. Most subjects of the group have one or two reviewers. |
| The latest review of each reviewer | Not selected. It loses the older visits. |
| A rating computed on each read | Removed. The rating sort and filters then read all reviews. |
| A PocketBase number field for the rating that a hook writes | Not selected. A write from the dashboard or from SQL could leave a wrong value. |

# Unresolved questions
[unresolved-questions]: #unresolved-questions

None.
