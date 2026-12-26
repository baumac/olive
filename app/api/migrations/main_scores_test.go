package migrations

import (
	"database/sql"
	"maps"
	"strings"
	"testing"

	"github.com/pocketbase/dbx"
	"github.com/pocketbase/pocketbase/core"
)

func indexNames(t *testing.T, app core.App) map[string]bool {
	t.Helper()
	var names []string
	if err := app.DB().Select("name").From("sqlite_master").Where(dbx.HashExp{"type": "index"}).Column(&names); err != nil {
		t.Fatal(err)
	}
	out := map[string]bool{}
	for _, name := range names {
		out[name] = true
	}
	return out
}

func TestMainScoresKeepExistingRatings(t *testing.T) {
	t.Parallel()
	app := newApp(t)
	before := indexNames(t, app)
	if err := mainScoresDown(app); err != nil {
		t.Fatal(err)
	}
	if names := indexNames(t, app); names["idx_reviews_restaurant_food"] || !names["idx_reviews_restaurant_overall"] || !names["idx_restaurant_overall_desc"] {
		t.Errorf("down: indexes %v", names)
	}
	rated := newRecord(t, app, "restaurants", map[string]any{"address": "Carrer 1", "name": "A"})
	unrated := newRecord(t, app, "restaurants", map[string]any{"address": "Carrer 2", "name": "B"})
	r := newRecord(t, app, "reviews", review(newUser(t, app, "ana"), rated, map[string]any{"space": 3, "service": 4, "food": 9, "price": 5}))

	if err := mainScoresUp(app); err != nil {
		t.Fatal(err)
	}
	if after := indexNames(t, app); !maps.Equal(before, after) {
		t.Errorf("up: indexes %v, want %v", after, before)
	}
	wantFood(t, app, rated.Id, 9)
	wantReviewers(t, app, rated.Id, 1)
	wantNoFood(t, app, unrated.Id, "migration")
	r.Set("food", 6)
	if err := app.Save(r); err != nil {
		t.Fatal(err)
	}
	wantFood(t, app, rated.Id, 6)

	var left int
	if err := app.DB().Select("COUNT(*)").From("sqlite_master").Where(dbx.NewExp("[[sql]] LIKE '%overall%'")).Row(&left); err != nil || left != 0 {
		t.Errorf("%d tables, indexes, or triggers have an overall, error %v", left, err)
	}

	if err := mainScoresDown(app); err != nil {
		t.Fatal(err)
	}
	var overall sql.NullFloat64
	if err := app.DB().Select("overall").From("restaurant_overall").Where(dbx.HashExp{"restaurant": rated.Id}).Row(&overall); err != nil || overall.Float64 != 4.5 {
		t.Errorf("down: overall %v, error %v, want 4.5", overall, err)
	}
	if err := app.DB().Select("overall").From("restaurant_overall").Where(dbx.HashExp{"restaurant": unrated.Id}).Row(&overall); err != nil || overall.Valid {
		t.Errorf("down: overall %v without reviews, error %v", overall, err)
	}
}

func TestReviewCollectionsCanBeCopied(t *testing.T) {
	t.Parallel()
	app := newApp(t)
	for _, k := range mainScores() {
		reviews, err := app.FindCollectionByNameOrId(k.reviews)
		if err != nil {
			t.Fatal(err)
		}
		dup := core.NewBaseCollection(k.reviews + "_copy")
		for _, f := range reviews.Fields {
			dup.Fields.Add(f)
		}
		for _, index := range reviews.Indexes {
			dup.Indexes = append(dup.Indexes, strings.ReplaceAll(index, k.reviews, dup.Name))
		}
		if err := app.Save(dup); err != nil {
			t.Errorf("%s: %v", k.reviews, err)
		}

		reviews.Fields.Add(&core.TextField{Name: "note"})
		if err := app.Save(reviews); err != nil {
			t.Fatal(err)
		}
		if name := "idx_" + k.reviews + "_" + k.score; !indexNames(t, app)[name] {
			t.Errorf("a change of the collection drops %s", name)
		}
	}
}
