package publicapi_test

import (
	"fmt"
	"net/http"
	"net/url"
	"strings"
	"testing"
)

func (e *env) allNames(path string) string {
	e.t.Helper()
	var out []string
	next := path
	for range 10 {
		var page struct {
			Items []struct {
				Name string `json:"name"`
			} `json:"items"`
			NextCursor *string `json:"next_cursor"`
		}
		e.expect(request{method: "GET", path: next}, http.StatusOK).decode(e.t, &page)
		for _, it := range page.Items {
			out = append(out, it.Name)
		}
		if page.NextCursor == nil {
			break
		}
		next = path + "&cursor=" + url.QueryEscape(*page.NextCursor)
	}
	return strings.Join(out, ",")
}

func TestListsByMainScore(t *testing.T) {
	t.Parallel()
	e := newEnv(t, testOptions)
	ana := e.signUp("ana@example.com", "Ana")
	joe := e.signUp("joe@example.com", "Joe")
	for _, c := range []struct {
		path   string
		body   string
		scores [4]string
	}{
		{"/v1/restaurants", `"location":` + testLocation, [4]string{"food", "service", "space", "price"}},
		{"/v1/recipes", `"ingredients":["lentils"],"steps":["Boil."]`, [4]string{"taste", "ease", "instructions", "value"}},
		{"/v1/pantry", `"category":"wine"`, [4]string{"taste", "aroma", "texture", "value"}},
	} {
		t.Run(c.path, func(t *testing.T) {
			ids := map[string]string{}
			for _, name := range []string{"Best", "Pretty", "Pair", "One", "None"} {
				body := `{"name":"` + name + `",` + c.body + `}`
				ids[name] = e.expect(request{method: "POST", path: c.path, body: body, token: ana.Token}, http.StatusCreated).object(t)["id"].(string)
			}
			add := func(user authToken, name string, main, second, others int) {
				t.Helper()
				body := fmt.Sprintf(`{"date":"2024-11-06","title":"T","%s":%d,"%s":%d,"%s":%d,"%s":%d}`,
					c.scores[0], main, c.scores[1], second, c.scores[2], others, c.scores[3], others)
				e.expect(request{method: "POST", path: c.path + "/" + ids[name] + "/reviews", body: body, token: user.Token}, http.StatusCreated)
			}
			// Pair and One have the same main score. Pair has more reviewers.
			// The other scores do not change the order.
			add(ana, "Best", 10, 1, 1)
			add(ana, "Pretty", 7, 9, 9)
			add(ana, "Pair", 9, 6, 6)
			add(joe, "Pair", 7, 6, 6)
			add(ana, "One", 8, 6, 6)

			main, second := c.scores[0], c.scores[1]
			for query, want := range map[string]string{
				"sort=-" + main:                                      "Best,Pair,One,Pretty,None",
				"sort=" + main:                                       "Pretty,One,Pair,Best,None",
				"sort=-" + main + ",name&limit=1":                    "Best,Pair,One,Pretty,None",
				"sort=" + main + "&limit=1":                          "Pretty,One,Pair,Best,None",
				"sort=name&" + main + "[gte]=8.5":                    "Best",
				"sort=name&" + main + "[gte]=8":                      "Best,One,Pair",
				"sort=name&" + second + "[gte]=6":                    "One,Pair,Pretty",
				"sort=-" + main + "&" + second + "[gte]=6&limit=1":   "Pair,One,Pretty",
				"sort=name&" + main + "[gte]=8&" + second + "[lt]=6": "Best",
				"sort=name&" + c.scores[2] + "[lte]=6":               "Best,One,Pair",
				"sort=name&" + c.scores[3] + "[gt]=6":                "Pretty",
			} {
				if got := e.allNames(c.path + "?" + query); got != want {
					t.Errorf("%s: %s, want %s", query, got, want)
				}
			}
			for _, score := range c.scores {
				e.expect(request{method: "GET", path: c.path + "?" + score + "[gte]=11"}, http.StatusBadRequest)
			}
			for _, query := range []string{"sort=-" + second, "sort=-overall", "overall[gte]=5"} {
				e.expect(request{method: "GET", path: c.path + "?" + query}, http.StatusBadRequest)
			}
		})
	}

	got := e.expect(request{method: "GET", path: "/v1/reviewers/" + ana.User.ID}, http.StatusOK).object(t)
	// The main scores of Ana are 10, 7, 9, and 8.
	for _, name := range []string{"restaurant_average_food", "recipe_average_taste", "pantry_item_average_taste"} {
		if got[name] != 8.5 {
			t.Errorf("%s is %v, want 8.5", name, got[name])
		}
	}
}
