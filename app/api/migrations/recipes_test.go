package migrations

import (
	"database/sql"
	"errors"
	"slices"
	"testing"

	"github.com/pocketbase/dbx"
	"github.com/pocketbase/pocketbase/core"
)

func recipeReview(user, recipe *core.Record, taste int) map[string]any {
	return map[string]any{"recipe": recipe.Id, "creator": user.Id, "title": "T", "date": "2024-11-06", "taste": taste, "ease": 8, "instructions": 8, "value": 8}
}

// storedRecipeTaste returns false when the recipe has no row.
func storedRecipeTaste(t *testing.T, app core.App, recipe string) (taste sql.NullFloat64, reviewers int, ok bool) {
	t.Helper()
	err := app.DB().NewQuery("SELECT [[taste]], [[reviewers]] FROM {{recipe_ratings}} WHERE [[recipe]] = {:id}").
		Bind(dbx.Params{"id": recipe}).Row(&taste, &reviewers)
	if errors.Is(err, sql.ErrNoRows) {
		return taste, reviewers, false
	}
	if err != nil {
		t.Fatal(err)
	}
	return taste, reviewers, true
}

func TestRecipeTriggers(t *testing.T) {
	t.Parallel()
	app := newApp(t)
	ana := newUser(t, app, "ana")
	joe := newUser(t, app, "joe")
	dalTag, vegan, lentils := newTag(t, app, "dal"), newTag(t, app, "vegan"), newTag(t, app, "lentils")
	dal := newRecord(t, app, "recipes", map[string]any{"name": "Dal", "ingredients": []string{"lentils"}, "steps": []string{"Boil."}, "tags": []string{dalTag, dalTag, vegan}})

	if taste, reviewers, ok := storedRecipeTaste(t, app, dal.Id); !ok || taste.Valid || reviewers != 0 {
		t.Errorf("new recipe: taste %v, reviewers %d, row %v", taste, reviewers, ok)
	}

	first := newRecord(t, app, "recipe_reviews", recipeReview(ana, dal, 9))
	newRecord(t, app, "recipe_reviews", recipeReview(joe, dal, 6))
	if taste, reviewers, _ := storedRecipeTaste(t, app, dal.Id); taste.Float64 != 7.5 || reviewers != 2 {
		t.Errorf("two reviews: taste %v, reviewers %d", taste, reviewers)
	}
	// Ana has 9 and 1. Joe has 6.
	again := newRecord(t, app, "recipe_reviews", recipeReview(ana, dal, 1))
	if taste, reviewers, _ := storedRecipeTaste(t, app, dal.Id); taste.Float64 != 5.5 || reviewers != 2 {
		t.Errorf("second review of Ana: taste %v, reviewers %d", taste, reviewers)
	}
	if err := app.Delete(again); err != nil {
		t.Fatal(err)
	}

	first.Set("taste", 1)
	if err := app.Save(first); err != nil {
		t.Fatal(err)
	}
	if taste, _, _ := storedRecipeTaste(t, app, dal.Id); taste.Float64 != 3.5 {
		t.Errorf("changed review: taste %v, want 3.5 of 1 and 6", taste)
	}

	var tags []string
	if err := app.DB().Select("tag").From("recipe_tags").Where(dbx.HashExp{"recipe": dal.Id}).OrderBy("tag").Column(&tags); err != nil {
		t.Fatal(err)
	}
	if want := sorted(dalTag, vegan); !slices.Equal(tags, want) {
		t.Errorf("tags %v", tags)
	}
	dal.Set("tags", []string{lentils})
	if err := app.Save(dal); err != nil {
		t.Fatal(err)
	}
	tags = nil
	if err := app.DB().Select("tag").From("recipe_tags").Where(dbx.HashExp{"recipe": dal.Id}).Column(&tags); err != nil || !slices.Equal(tags, []string{lentils}) {
		t.Errorf("changed tags %v, error %v", tags, err)
	}

	if err := app.Delete(joe); err != nil {
		t.Fatal(err)
	}
	if err := app.Delete(first); err != nil {
		t.Fatal(err)
	}
	if taste, reviewers, ok := storedRecipeTaste(t, app, dal.Id); !ok || taste.Valid || reviewers != 0 {
		t.Errorf("no reviews: taste %v, reviewers %d, row %v", taste, reviewers, ok)
	}
	if err := app.Delete(dal); err != nil {
		t.Fatal(err)
	}
	if _, _, ok := storedRecipeTaste(t, app, dal.Id); ok {
		t.Error("deleted recipe still has a row")
	}
}
