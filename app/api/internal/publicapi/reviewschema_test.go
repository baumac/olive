package publicapi_test

import (
	"strings"
	"testing"

	"github.com/pocketbase/pocketbase/core"
)

func TestReviewSchemaGuard(t *testing.T) {
	t.Parallel()
	e := newEnv(t, testOptions)
	reviews, err := e.app.FindCollectionByNameOrId("reviews")
	if err != nil {
		t.Fatal(err)
	}
	reviews.Fields.RemoveByName("price")
	err = e.app.Save(reviews)
	if err == nil || !strings.Contains(err.Error(), "rating triggers of the reviews table use the price field") {
		t.Errorf("save error is %v, want the rating triggers message", err)
	}

	reviews, err = e.app.FindCollectionByNameOrId("reviews")
	if err != nil {
		t.Fatal(err)
	}
	reviews.Fields.Add(&core.TextField{Name: "note"})
	if err := e.app.Save(reviews); err != nil {
		t.Errorf("a new field: %v", err)
	}
}

func TestRecipeReviewSchemaGuard(t *testing.T) {
	t.Parallel()
	e := newEnv(t, testOptions)
	reviews, err := e.app.FindCollectionByNameOrId("recipe_reviews")
	if err != nil {
		t.Fatal(err)
	}
	reviews.Fields.RemoveByName("value")
	err = e.app.Save(reviews)
	if err == nil || !strings.Contains(err.Error(), "recipe_reviews table use the value field") {
		t.Errorf("save error is %v, want the rating triggers message", err)
	}
}
