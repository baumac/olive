package oliveapi_test

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/baumac/olive/specs/api/sdk/server/go"
	"github.com/oapi-codegen/nullable"
)

const reviewJSON = `{
	"id": "r7d4f0h2j9l5s3v", "restaurant": "k3x9m2p7q1w8z4a", "restaurant_name": "Luigi's",
	"space": 7, "service": 9, "food": 8, "price": 6, "title": "Best carbonara in town",
	"creator": {"id": "u2g6k0m4o8q1s5w", "name": "Joe"},
	"created": "2024-11-04T01:38:00.431Z", "updated": "2024-11-05T09:12:00.000Z"
}`

// fakeServer embeds the interface. A test implements only the operations
// that it calls.
type fakeServer struct {
	oliveapi.StrictServerInterface
	listReviews      func(oliveapi.ListRestaurantReviewsRequestObject) oliveapi.ListRestaurantReviewsResponseObject
	getRestaurant    func(oliveapi.GetRestaurantRequestObject) oliveapi.GetRestaurantResponseObject
	createRestaurant func(oliveapi.CreateRestaurantRequestObject) oliveapi.CreateRestaurantResponseObject
	updateRestaurant func(oliveapi.UpdateRestaurantRequestObject) oliveapi.UpdateRestaurantResponseObject
	signIn           func(oliveapi.SignInRequestObject) oliveapi.SignInResponseObject
}

func (f *fakeServer) ListRestaurantReviews(_ context.Context, r oliveapi.ListRestaurantReviewsRequestObject) (oliveapi.ListRestaurantReviewsResponseObject, error) {
	return f.listReviews(r), nil
}

func (f *fakeServer) GetRestaurant(_ context.Context, r oliveapi.GetRestaurantRequestObject) (oliveapi.GetRestaurantResponseObject, error) {
	return f.getRestaurant(r), nil
}

func (f *fakeServer) CreateRestaurant(_ context.Context, r oliveapi.CreateRestaurantRequestObject) (oliveapi.CreateRestaurantResponseObject, error) {
	return f.createRestaurant(r), nil
}

func (f *fakeServer) UpdateRestaurant(_ context.Context, r oliveapi.UpdateRestaurantRequestObject) (oliveapi.UpdateRestaurantResponseObject, error) {
	return f.updateRestaurant(r), nil
}

func (f *fakeServer) SignIn(_ context.Context, r oliveapi.SignInRequestObject) (oliveapi.SignInResponseObject, error) {
	return f.signIn(r), nil
}

func serve(t *testing.T, f *fakeServer, method, target, contentType, body string) *httptest.ResponseRecorder {
	t.Helper()
	h := oliveapi.HandlerWithOptions(
		oliveapi.NewStrictHandler(f, nil),
		oliveapi.StdHTTPServerOptions{BaseURL: "/v1"},
	)
	req := httptest.NewRequest(method, target, strings.NewReader(body))
	if contentType != "" {
		req.Header.Set("Content-Type", contentType)
	}
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	return rec
}

func TestReviewReadsScores(t *testing.T) {
	var r oliveapi.RestaurantReview
	if err := json.Unmarshal([]byte(reviewJSON), &r); err != nil {
		t.Fatal(err)
	}
	if r.Space != 7 || r.Service != 9 || r.Food != 8 || r.Price != 6 || r.RestaurantName != "Luigi's" {
		t.Errorf("got %+v", r)
	}
}

func TestMergePatchSeparatesMissingAndNull(t *testing.T) {
	f := &fakeServer{}
	var got oliveapi.RestaurantPatch
	f.updateRestaurant = func(r oliveapi.UpdateRestaurantRequestObject) oliveapi.UpdateRestaurantResponseObject {
		got = *r.Body
		return oliveapi.UpdateRestaurant200JSONResponse{}
	}
	rec := serve(t, f, http.MethodPatch, "/v1/restaurants/k3x9m2p7q1w8z4a",
		"application/merge-patch+json", `{"description": null}`)
	if rec.Code != http.StatusOK {
		t.Fatalf("status %d: %s", rec.Code, rec.Body)
	}
	if !got.Description.IsNull() {
		t.Error("description: want null")
	}
	if got.Tags.IsSpecified() {
		t.Error("tags: want missing")
	}
	if got.Name != nil {
		t.Error("name: want missing")
	}
}

func TestDeepObjectAndExplodedFilters(t *testing.T) {
	f := &fakeServer{}
	var got oliveapi.ListRestaurantReviewsParams
	f.listReviews = func(r oliveapi.ListRestaurantReviewsRequestObject) oliveapi.ListRestaurantReviewsResponseObject {
		got = r.Params
		return oliveapi.ListRestaurantReviews200JSONResponse{Items: []oliveapi.RestaurantReview{}}
	}
	rec := serve(t, f, http.MethodGet,
		"/v1/restaurants/k3x9m2p7q1w8z4a/reviews?food[gte]=4&food[lt]=5"+
			"&creator[in]=u5n1c8r3t6y0b2e&creator[in]=u2g6k0m4o8q1s5w"+
			"&created[gte]=2024-11-01T00:00:00.000Z", "", "")
	if rec.Code != http.StatusOK {
		t.Fatalf("status %d: %s", rec.Code, rec.Body)
	}
	if got.Food == nil || *got.Food.Gte != 4 || *got.Food.Lt != 5 || got.Food.Eq != nil {
		t.Errorf("food: got %+v", got.Food)
	}
	if got.CreatorIn == nil || strings.Join(*got.CreatorIn, ",") != "u5n1c8r3t6y0b2e,u2g6k0m4o8q1s5w" {
		t.Errorf("creator[in]: got %v", got.CreatorIn)
	}
	if got.Created == nil || *got.Created.Gte != "2024-11-01T00:00:00.000Z" {
		t.Errorf("created: got %+v", got.Created)
	}
}

func TestNextCursorNullOnLastPage(t *testing.T) {
	f := &fakeServer{}
	f.listReviews = func(oliveapi.ListRestaurantReviewsRequestObject) oliveapi.ListRestaurantReviewsResponseObject {
		return oliveapi.ListRestaurantReviews200JSONResponse{
			Items:      []oliveapi.RestaurantReview{},
			NextCursor: nullable.NewNullNullable[oliveapi.NextCursor](),
		}
	}
	rec := serve(t, f, http.MethodGet, "/v1/restaurants/k3x9m2p7q1w8z4a/reviews", "", "")
	if want := `{"items":[],"next_cursor":null}`; strings.TrimSpace(rec.Body.String()) != want {
		t.Errorf("got %s, want %s", rec.Body, want)
	}
}

func TestProblemResponse(t *testing.T) {
	f := &fakeServer{}
	f.getRestaurant = func(oliveapi.GetRestaurantRequestObject) oliveapi.GetRestaurantResponseObject {
		return oliveapi.GetRestaurant404ApplicationProblemPlusJSONResponse{
			NotFoundApplicationProblemPlusJSONResponse: oliveapi.NotFoundApplicationProblemPlusJSONResponse{
				Type: "about:blank", Title: "Not Found", Status: 404,
			},
		}
	}
	rec := serve(t, f, http.MethodGet, "/v1/restaurants/k3x9m2p7q1w8z4a", "", "")
	if rec.Code != http.StatusNotFound {
		t.Errorf("status %d", rec.Code)
	}
	if ct := rec.Header().Get("Content-Type"); ct != "application/problem+json" {
		t.Errorf("content type %q", ct)
	}
	var p oliveapi.Problem
	if err := json.Unmarshal(rec.Body.Bytes(), &p); err != nil || p.Title != "Not Found" {
		t.Errorf("body %s: %v", rec.Body, err)
	}
}

func TestResponseHeaders(t *testing.T) {
	f := &fakeServer{}
	location := "/v1/restaurants/k3x9m2p7q1w8z4a"
	f.createRestaurant = func(oliveapi.CreateRestaurantRequestObject) oliveapi.CreateRestaurantResponseObject {
		return oliveapi.CreateRestaurant201JSONResponse{
			Headers: oliveapi.CreateRestaurant201ResponseHeaders{Location: &location},
		}
	}
	f.signIn = func(oliveapi.SignInRequestObject) oliveapi.SignInResponseObject {
		return oliveapi.SignIn429ApplicationProblemPlusJSONResponse{
			TooManyRequestsApplicationProblemPlusJSONResponse: oliveapi.TooManyRequestsApplicationProblemPlusJSONResponse{
				Headers: oliveapi.TooManyRequestsResponseHeaders{RetryAfter: 60},
			},
		}
	}
	rec := serve(t, f, http.MethodPost, "/v1/restaurants", "application/json", `{"name": "Luigi's"}`)
	if rec.Code != http.StatusCreated || rec.Header().Get("Location") != location {
		t.Errorf("create: status %d, Location %q", rec.Code, rec.Header().Get("Location"))
	}
	rec = serve(t, f, http.MethodPost, "/v1/users/tokens", "application/json",
		`{"email": "ana@example.com", "password": "correct-horse-battery"}`)
	if rec.Code != http.StatusTooManyRequests || rec.Header().Get("Retry-After") != "60" {
		t.Errorf("sign in: status %d, Retry-After %q", rec.Code, rec.Header().Get("Retry-After"))
	}
}
