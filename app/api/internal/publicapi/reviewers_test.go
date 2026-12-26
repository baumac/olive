package publicapi_test

import (
	"fmt"
	"net/http"
	"net/url"
	"strings"
	"testing"
	"time"
)

func TestReviewsByFood(t *testing.T) {
	t.Parallel()
	e := newEnv(t, testOptions)
	ana := e.signUp("ana@example.com", "Ana")
	joe := e.signUp("joe@example.com", "Joe")
	sam := e.signUp("sam@example.com", "Sam")
	id := e.createRestaurant(ana.Token, `{"name":"Luigi's"}`)["id"].(string)
	reviews := "/v1/restaurants/" + id + "/reviews"

	low := e.createReview(ana.Token, id, `{"date":"2024-11-06","space":4,"service":5,"food":6,"price":7,"title":"Low"}`)
	e.createReview(joe.Token, id, `{"date":"2024-11-06","space":7,"service":9,"food":8,"price":6,"title":"High"}`)
	e.createReview(sam.Token, id, `{"date":"2024-11-06","space":7,"service":7,"food":7,"price":7,"title":"Mid"}`)

	if _, ok := low["overall"]; ok {
		t.Errorf("create: the review has an overall: %v", low)
	}
	lowPath := reviews + "/" + low["id"].(string)
	patched := e.expect(request{method: "PATCH", path: lowPath, body: `{"food":5}`, token: ana.Token}, http.StatusOK).object(t)
	if patched["food"] != 5.0 {
		t.Errorf("patch: food %v, want 5", patched["food"])
	}

	restaurant := e.expect(request{method: "GET", path: "/v1/restaurants/" + id}, http.StatusOK).object(t)
	if got := restaurant["rating"].(map[string]any)["food"]; got != 6.7 {
		t.Errorf("rating.food %v, want 6.7, the average of 5, 8, and 7", got)
	}

	list := func(path string) string {
		t.Helper()
		var p struct {
			Items []struct {
				Title string `json:"title"`
			} `json:"items"`
		}
		e.expect(request{method: "GET", path: path}, http.StatusOK).decode(t, &p)
		var out []string
		for _, it := range p.Items {
			out = append(out, it.Title)
		}
		return strings.Join(out, ",")
	}
	joeReviews := "/v1/reviewers/" + joe.User.ID + "/restaurant-reviews"
	for query, want := range map[string]struct{ all, joe string }{
		"sort=food":              {"Low,Mid,High", "High"},
		"sort=-food,-date":       {"High,Mid,Low", "High"},
		"food[eq]=8":             {"High", "High"},
		"food[eq]=5":             {"Low", ""},
		"food[gte]=7&sort=-food": {"High,Mid", "High"},
		"food[lt]=7":             {"Low", ""},
	} {
		for path, want := range map[string]string{reviews: want.all, "/v1/restaurant-reviews": want.all, joeReviews: want.joe} {
			if got := list(path + "?" + query); got != want {
				t.Errorf("%s?%s: %q, want %q", path, query, got, want)
			}
		}
	}

	first := e.expect(request{method: "GET", path: reviews + "?sort=-food,-date&limit=2"}, http.StatusOK).object(t)
	cursor := url.QueryEscape(first["next_cursor"].(string))
	if got := list(reviews + "?sort=-food,-date&limit=2&cursor=" + cursor); got != "Low" {
		t.Errorf("second page by food: %q", got)
	}

	for _, query := range []string{"food[gte]=0.5", "food[gte]=x", "sort=-overall", "overall[gte]=5"} {
		e.expect(request{method: "GET", path: reviews + "?" + query}, http.StatusBadRequest)
	}
	e.expect(request{method: "PATCH", path: lowPath, body: `{"overall":9}`, token: ana.Token}, http.StatusBadRequest)
	e.expect(request{method: "POST", path: "/v1/restaurants/" + e.createRestaurant(ana.Token, `{"name":"Other"}`)["id"].(string) + "/reviews",
		body: `{"overall":9,"space":7,"service":9,"food":8,"price":6,"title":"X"}`, token: ana.Token}, http.StatusBadRequest)
}

func TestReviewers(t *testing.T) {
	t.Parallel()
	e := newEnv(t, testOptions)
	ana := e.signUp("ana@example.com", "Ana")
	joe := e.signUp("joe@example.com", "Joe")
	sam := e.signUp("sam@example.com", "Sam")
	luigi := e.createRestaurant(ana.Token, `{"name":"Luigi's"}`)["id"].(string)
	sole := e.createRestaurant(joe.Token, `{"name":"Can Sole"}`)["id"].(string)
	e.createReview(ana.Token, luigi, `{"date":"2024-11-04","space":4,"service":4,"food":4,"price":5,"title":"Ana at Luigi"}`)
	time.Sleep(2 * time.Millisecond)
	e.createReview(joe.Token, luigi, `{"date":"2024-11-05","space":2,"service":2,"food":2,"price":2,"title":"Joe at Luigi"}`)
	time.Sleep(2 * time.Millisecond)
	e.createReview(ana.Token, sole, `{"date":"2024-11-06","space":7,"service":9,"food":8,"price":6,"title":"Ana at Sole"}`)

	t.Run("the profile has only public fields", func(t *testing.T) {
		got := e.expect(request{method: "GET", path: "/v1/reviewers/" + ana.User.ID}, http.StatusOK).object(t)
		want := map[string]any{"id": ana.User.ID, "name": "Ana", "restaurant_review_count": 2.0, "restaurant_average_food": 6.0, "restaurant_count": 1.0,
			"recipe_review_count": 0.0, "recipe_average_taste": nil, "recipe_count": 0.0,
			"pantry_item_review_count": 0.0, "pantry_item_average_taste": nil, "pantry_item_count": 0.0, "list_count": 1.0}
		if len(got) != len(want) {
			t.Errorf("profile %v, want only %v", got, want)
		}
		for k, v := range want {
			if got[k] != v {
				t.Errorf("profile %s is %v, want %v", k, got[k], v)
			}
		}
		empty := e.expect(request{method: "GET", path: "/v1/reviewers/" + sam.User.ID, token: joe.Token}, http.StatusOK).object(t)
		average, ok := empty["restaurant_average_food"]
		if empty["restaurant_review_count"] != 0.0 || !ok || average != nil || empty["restaurant_count"] != 0.0 {
			t.Errorf("profile without reviews: %v", empty)
		}
	})

	t.Run("the average is rounded to one decimal", func(t *testing.T) {
		tom := e.signUp("tom@example.com", "Tom")
		for name, food := range map[string]int{"Tom A": 8, "Tom B": 7, "Tom C": 7} {
			id := e.createRestaurant(tom.Token, fmt.Sprintf(`{"name":%q}`, name))["id"].(string)
			e.createReview(tom.Token, id, fmt.Sprintf(`{"date":"2024-11-06","space":7,"service":7,"food":%d,"price":7,"title":"T"}`, food))
		}
		got := e.expect(request{method: "GET", path: "/v1/reviewers/" + tom.User.ID}, http.StatusOK).object(t)
		if got["restaurant_average_food"] != 7.3 || got["restaurant_count"] != 3.0 {
			t.Errorf("profile %v, want an average of 7.3 for 8, 7, and 7, and 3 restaurants", got)
		}
		var page struct {
			Items []struct {
				Name string `json:"name"`
			} `json:"items"`
		}
		e.expect(request{method: "GET", path: "/v1/restaurants?sort=name&creator[eq]=" + tom.User.ID}, http.StatusOK).decode(t, &page)
		if len(page.Items) != 3 || page.Items[0].Name != "Tom A" {
			t.Errorf("restaurants of the user: %v", page.Items)
		}
	})

	t.Run("the list has only the reviews of the user", func(t *testing.T) {
		list := func(id, query string) (string, *string) {
			t.Helper()
			var p struct {
				Items []struct {
					Title   string `json:"title"`
					Creator struct {
						ID string `json:"id"`
					} `json:"creator"`
				} `json:"items"`
				NextCursor *string `json:"next_cursor"`
			}
			e.expect(request{method: "GET", path: "/v1/reviewers/" + id + "/restaurant-reviews?" + query}, http.StatusOK).decode(t, &p)
			var out []string
			for _, it := range p.Items {
				if it.Creator.ID != id {
					t.Errorf("%s: creator %s, want %s", it.Title, it.Creator.ID, id)
				}
				out = append(out, it.Title)
			}
			return strings.Join(out, ","), p.NextCursor
		}
		for query, want := range map[string]string{
			"":                        "Ana at Sole,Ana at Luigi",
			"restaurant[eq]=" + luigi: "Ana at Luigi",
			"restaurant[in]=" + sole:  "Ana at Sole",
			"sort=title":              "Ana at Luigi,Ana at Sole",
			"search=sole":             "Ana at Sole",
			"food[gte]=5":             "Ana at Sole",
		} {
			if got, _ := list(ana.User.ID, query); got != want {
				t.Errorf("%q: %q, want %q", query, got, want)
			}
		}
		if got, _ := list(sam.User.ID, ""); got != "" {
			t.Errorf("user without reviews: %q", got)
		}

		first, next := list(ana.User.ID, "limit=1")
		second, end := list(ana.User.ID, "limit=1&cursor="+url.QueryEscape(*next))
		if first+"|"+second != "Ana at Sole|Ana at Luigi" || end != nil {
			t.Errorf("pages %q|%q, next %v", first, second, end)
		}
		e.expect(request{method: "GET", path: "/v1/reviewers/" + joe.User.ID + "/restaurant-reviews?cursor=" + url.QueryEscape(*next)}, http.StatusBadRequest)
	})

	t.Run("errors", func(t *testing.T) {
		unknown := "/v1/reviewers/aaaaaaaaaaaaaaa"
		e.expect(request{method: "GET", path: unknown}, http.StatusNotFound)
		e.expect(request{method: "GET", path: unknown + "/restaurant-reviews"}, http.StatusNotFound)
		e.expect(request{method: "GET", path: unknown + "/restaurant-reviews?sort=bad"}, http.StatusBadRequest)
		// The API keeps no aliases for old names. See decision 00001.
		for _, path := range []string{"/v1/reviews", "/v1/reviewers/" + ana.User.ID + "/reviews"} {
			if p := e.expect(request{method: "GET", path: path}, http.StatusNotFound).object(t); p["detail"] != "The path does not exist." {
				t.Errorf("%s: problem %v, want a path that does not exist", path, p)
			}
		}
		e.expect(request{method: "GET", path: "/v1/reviewers/BAD"}, http.StatusBadRequest)
		e.expect(request{method: "GET", path: "/v1/reviewers/BAD"}, http.StatusBadRequest)
		e.expect(request{method: "GET", path: "/v1/reviewers/" + ana.User.ID + "/restaurant-reviews?creator[eq]=" + joe.User.ID}, http.StatusBadRequest)
		e.expect(request{method: "GET", path: "/v1/reviewers/" + ana.User.ID, token: "not-a-token"}, http.StatusUnauthorized)
	})
}
