package publicapi

import (
	"strings"
	"testing"

	"github.com/pocketbase/dbx"
	"github.com/pocketbase/pocketbase/core"
)

func TestRestaurantListsUseIndexes(t *testing.T) {
	t.Parallel()
	s := newTestServer(t)
	for _, c := range []struct {
		name   string
		sort   string
		filter func(w *where)
		cursor bool
		// sorts allows a temporary B-tree for the food sort. A list has
		// at most 500 restaurants.
		sorts bool
		// covering allows a scan of restaurants in the order of an index.
		covering bool
		want     string
	}{
		{name: "sort -food", sort: "-food", want: "SCAN restaurant_ratings USING INDEX idx_restaurant_ratings_food_desc"},
		{name: "sort -food after cursor", sort: "-food", cursor: true, want: "SEARCH restaurant_ratings USING INDEX idx_restaurant_ratings_food_desc"},
		{name: "sort food after cursor", sort: "food", cursor: true, want: "SEARCH restaurant_ratings USING INDEX idx_restaurant_ratings_food_asc"},
		{name: "sort food,name after cursor", sort: "food,name", cursor: true, want: "SEARCH restaurant_ratings USING INDEX idx_restaurant_ratings_food_asc"},
		{name: "food filter", sort: "name", filter: func(w *where) {
			w.joinRatings(restaurantSubject)
			w.compare(restaurantSubject.averageColumn("food"), []comparison{{">=", 4.0}})
		}, covering: true, want: "SCAN restaurants USING COVERING INDEX idx_restaurants_name"},
		{name: "tags has", sort: "name", filter: func(w *where) {
			w.tagFilters(restaurantSubject, new("italian"), nil, nil)
		}, want: "SEARCH restaurant_tags USING PRIMARY KEY (tag=?)"},
		{name: "tags has finds the name", sort: "name", filter: func(w *where) {
			w.tagFilters(restaurantSubject, new("italian"), nil, nil)
		}, want: "INDEX idx_tags_name (name=?)"},
		{name: "tags has any and all", sort: "-created", filter: func(w *where) {
			w.tagFilters(restaurantSubject, nil, &[]string{"italian", "pizza"}, &[]string{"cheap", "late"})
		}, want: "SEARCH restaurant_tags USING PRIMARY KEY (tag=?)"},
		{name: "list -created", sort: "-created", filter: func(w *where) { w.inList(restaurantSubject, new("k3x9m2p7q1w8z4a")) }, want: "SEARCH list_items USING COVERING INDEX idx_list_items_list_restaurant (list=?)"},
		{name: "list -food", sort: "-food", filter: func(w *where) { w.inList(restaurantSubject, new("k3x9m2p7q1w8z4a")) }, sorts: true, want: "SEARCH list_items USING COVERING INDEX idx_list_items_list_restaurant (list=?)"},
		{name: "list name", sort: "name", filter: func(w *where) { w.inList(restaurantSubject, new("k3x9m2p7q1w8z4a")) }, want: "SEARCH list_items USING COVERING INDEX idx_list_items_list_restaurant (list=?)"},
	} {
		t.Run(c.name, func(t *testing.T) {
			keys, sort, detail := parseSort(&c.sort, "restaurants", restaurantSorts)
			if detail != "" {
				t.Fatal(detail)
			}
			w := newWhere()
			if sortsBy(sort, "food") {
				w.joinRatings(restaurantSubject)
			}
			if c.filter != nil {
				c.filter(w)
			}
			if c.cursor {
				after := make([]any, len(keys))
				for i := range after {
					after[i] = 1.0
				}
				w.keyset(keys, after)
			}
			plan := queryPlan(t, s, s.sortQuery("restaurants", w, keys, defaultLimit+1).Build())
			if !strings.Contains(plan, c.want) {
				t.Errorf("plan has no %q:\n%s", c.want, plan)
			}
			for _, bad := range []string{"SCAN restaurants", "reviews", "json_each"} {
				if strings.Contains(plan, bad) && !(c.covering && bad == "SCAN restaurants") {
					t.Errorf("plan has %q:\n%s", bad, plan)
				}
			}
			if !c.sorts && sortsBy(sort, "food") && strings.Contains(plan, "TEMP B-TREE") {
				t.Errorf("plan sorts rows:\n%s", plan)
			}
		})
	}
}

func TestRatingsUseIndexes(t *testing.T) {
	t.Parallel()
	s := newTestServer(t)
	ids := []any{"k3x9m2p7q1w8z4a", "u5n1c8r3t6y0b2e"}
	for _, c := range []struct {
		sub  subject
		want string
	}{
		{restaurantSubject, "SEARCH restaurant_ratings USING PRIMARY KEY (restaurant=?)"},
		{recipeSubject, "SEARCH recipe_ratings USING PRIMARY KEY (recipe=?)"},
		{pantryItemSubject, "SEARCH pantry_item_ratings USING PRIMARY KEY (pantry_item=?)"},
	} {
		p := queryPlan(t, s, s.ratingsQuery(c.sub, ids))
		if !strings.Contains(p, c.want) {
			t.Errorf("%s plan has no %q:\n%s", c.sub.Parent, c.want, p)
		}
	}
}

// queryPlan gets the lines of EXPLAIN QUERY PLAN for q.
func queryPlan(t *testing.T, s *Server, q *dbx.Query) string {
	t.Helper()
	var rows []struct {
		Detail string `db:"detail"`
	}
	if err := s.app.DB().NewQuery("EXPLAIN QUERY PLAN " + q.SQL()).Bind(q.Params()).All(&rows); err != nil {
		t.Fatal(err)
	}
	lines := make([]string, len(rows))
	for i, r := range rows {
		lines[i] = r.Detail
	}
	return strings.Join(lines, "\n")
}

func TestGalleryUsesIndexes(t *testing.T) {
	t.Parallel()
	s := newTestServer(t)
	w := galleryWhere(restaurantSubject, false, "k3x9m2p7q1w8z4a")
	w.keyset(restaurantSubject.galleryKeys, []any{8, "2024-11-04 01:26:55.002Z", "r1b8c5e2g9i6k3m", "2024-11-04 01:26:55.002Z", "p4h7j1l5n9q2s6v"})
	for name, p := range map[string]string{
		"page":  queryPlan(t, s, s.sortQuery("review_photos", w, restaurantSubject.galleryKeys, defaultLimit+1).Build()),
		"cover": queryPlan(t, s, s.coverQuery(restaurantSubject, []string{"k3x9m2p7q1w8z4a", "u5n1c8r3t6y0b2e"})),
	} {
		for _, want := range []string{"SEARCH reviews USING INDEX idx_reviews_restaurant", "idx_review_photos_review_created (review=?)"} {
			if !strings.Contains(p, want) {
				t.Errorf("%s plan has no %q:\n%s", name, want, p)
			}
		}
		if strings.Contains(p, "SCAN") && !strings.Contains(p, "SCAN (subquery") {
			t.Errorf("%s plan scans a table:\n%s", name, p)
		}
	}
}

func TestReviewsByFoodUseIndexes(t *testing.T) {
	t.Parallel()
	s := newTestServer(t)
	restaurant := func(w *where) { w.idFilters("reviews", "restaurant", new("k3x9m2p7q1w8z4a"), nil) }
	creator := func(w *where) { w.idFilters("reviews", "creator", new("u5n1c8r3t6y0b2e"), nil) }
	const cursorRange, filterRange = "(food,date,created,id)", "food>"
	foodCursor := []any{8, "2024-11-06", "2024-11-06 19:02:11.120Z", "r1b8c5e2g9i6k3m"}
	for _, c := range []struct {
		name   string
		sort   string
		filter func(w *where)
		food   bool
		after  []any
		want   []string
	}{
		{name: "restaurant", sort: "-food,-date", filter: restaurant, want: []string{"idx_reviews_restaurant_food"}},
		{name: "restaurant after cursor", sort: "-food,-date", filter: restaurant, after: foodCursor, want: []string{"idx_reviews_restaurant_food", cursorRange}},
		{name: "restaurant ascending after cursor", sort: "food,date", filter: restaurant, after: foodCursor, want: []string{"idx_reviews_restaurant_food", cursorRange}},
		{name: "restaurant with food filter", sort: "-food,-date", filter: restaurant, food: true, want: []string{"idx_reviews_restaurant_food", filterRange}},
		{name: "reviewer", sort: "-food,-date", filter: creator, want: []string{"idx_reviews_creator_food"}},
		{name: "reviewer after cursor", sort: "food,date", filter: creator, after: foodCursor, want: []string{"idx_reviews_creator_food", cursorRange}},
		{name: "all", sort: "-food,-date", want: []string{"idx_reviews_food"}},
		{name: "all after cursor", sort: "-food,-date", after: foodCursor, want: []string{"idx_reviews_food", cursorRange}},
		{name: "all with food filter", sort: "-food,-date", food: true, want: []string{"idx_reviews_food", filterRange}},
		{name: "restaurant by created with food filter", sort: "-created", filter: restaurant, food: true, want: []string{"idx_reviews_restaurant_created"}},
		{name: "all by created with food filter", sort: "-created", food: true, want: []string{"idx_reviews_created"}},
		{name: "all by title with food filter", sort: "title", food: true, want: []string{"idx_reviews_title"}},
		{name: "restaurant by date with food filter", sort: "-date", filter: restaurant, food: true, want: []string{"idx_reviews_restaurant_date"}},
		{name: "restaurant by date", sort: "-date", filter: restaurant, want: []string{"idx_reviews_restaurant_date"}},
		{name: "restaurant by date after cursor", sort: "-date", filter: restaurant,
			after: []any{"2024-11-06", "2024-11-06 19:02:11.120Z", "r1b8c5e2g9i6k3m"}, want: []string{"idx_reviews_restaurant_date", "(date,created,id)"}},
		{name: "reviewer by date", sort: "-date", filter: creator, want: []string{"idx_reviews_creator_date"}},
		{name: "all by date with food filter", sort: "-date", food: true, want: []string{"idx_reviews_date"}},
	} {
		t.Run(c.name, func(t *testing.T) {
			keys, sort, detail := parseSort(&c.sort, "reviews", restaurantSubject.reviewSorts)
			if detail != "" {
				t.Fatal(detail)
			}
			w := newWhere()
			if c.filter != nil {
				c.filter(w)
			}
			if c.food {
				w.compare(restaurantSubject.scoreFilter("food", sort), []comparison{{">=", 8}})
			}
			if c.after != nil {
				w.keyset(keys, c.after)
			}
			plan := queryPlan(t, s, s.sortQuery("reviews", w, keys, defaultLimit+1).Build())
			for _, want := range c.want {
				if !strings.Contains(plan, want) {
					t.Errorf("plan has no %q:\n%s", want, plan)
				}
			}
			if strings.Contains(plan, "TEMP B-TREE") {
				t.Errorf("plan sorts rows:\n%s", plan)
			}
		})
	}
}

func TestReviewerStatsUseIndexes(t *testing.T) {
	t.Parallel()
	s := newTestServer(t)
	plan := queryPlan(t, s, s.reviewerStatsQuery("u5n1c8r3t6y0b2e"))
	for _, want := range []string{"SEARCH reviews USING COVERING INDEX idx_reviews_creator_food", "COVERING INDEX idx_restaurants_creator_created"} {
		if !strings.Contains(plan, want) {
			t.Errorf("plan has no %q:\n%s", want, plan)
		}
	}
	if strings.Contains(plan, "SCAN") {
		t.Errorf("plan scans a table:\n%s", plan)
	}
}

func TestReviewerRestaurantsUseIndex(t *testing.T) {
	t.Parallel()
	s := newTestServer(t)
	sort := "-created"
	keys, _, detail := parseSort(&sort, "restaurants", restaurantSorts)
	if detail != "" {
		t.Fatal(detail)
	}
	for name, cursor := range map[string]bool{"first page": false, "after cursor": true} {
		t.Run(name, func(t *testing.T) {
			w := newWhere()
			w.idFilters("restaurants", "creator", new("u5n1c8r3t6y0b2e"), nil)
			if cursor {
				w.keyset(keys, []any{"2024-11-04 01:26:55.002Z", "k3x9m2p7q1w8z4a"})
			}
			plan := queryPlan(t, s, s.sortQuery("restaurants", w, keys, 7).Build())
			if !strings.Contains(plan, "idx_restaurants_creator_created") || strings.Contains(plan, "TEMP B-TREE") {
				t.Errorf("plan does not read the creator index in order:\n%s", plan)
			}
		})
	}
}

func TestListsUseIndexes(t *testing.T) {
	t.Parallel()
	s := newTestServer(t)
	restaurants, err := s.app.FindCollectionByNameOrId("restaurants")
	if err != nil {
		t.Fatal(err)
	}
	page := make([]*core.Record, 20)
	for i := range page {
		page[i] = core.NewRecord(restaurants)
	}
	w := listItemsWhere(restaurantSubject, "l7d2f9h4j1k8m3p")
	w.keyset(restaurantSubject.listItemKeys, []any{"2024-11-04 01:26:55.002Z", "k3x9m2p7q1w8z4a"})
	for name, c := range map[string]struct {
		plan string
		want []string
	}{
		"favorites of a page":   {queryPlan(t, s, s.favoritesQuery(restaurantSubject, "u5n1c8r3t6y0b2e", page...).Build()), []string{"idx_lists_favorites", "idx_list_items_list_restaurant"}},
		"restaurants of a list": {queryPlan(t, s, s.sortQuery("list_items", w, restaurantSubject.listItemKeys, defaultLimit+1).Build()), []string{"idx_list_items_list_created"}},
	} {
		for _, want := range c.want {
			if !strings.Contains(c.plan, want) {
				t.Errorf("%s: plan has no %q:\n%s", name, want, c.plan)
			}
		}
		if strings.Contains(c.plan, "TEMP B-TREE") || strings.Contains(c.plan, "SCAN") {
			t.Errorf("%s: plan sorts or scans:\n%s", name, c.plan)
		}
	}
}
