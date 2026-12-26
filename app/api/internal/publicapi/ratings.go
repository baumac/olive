package publicapi

import (
	"maps"
	"math"
	"slices"

	oliveapi "github.com/baumac/olive/specs/api/sdk/server/go"
	"github.com/pocketbase/dbx"
	"github.com/pocketbase/pocketbase/core"
)

// averageColumn is NULL for a parent without reviews. It needs joinRatings.
// See decision 00005.
func (sub subject) averageColumn(name string) string {
	return column(sub.Ratings, name)
}

// joinRatings reads the stored averages. Each parent has a row. The inner
// join lets SQLite read the parents in the order of a ratings index.
func (w *where) joinRatings(sub subject) {
	w.joins = append(w.joins, join{
		inner: true,
		table: "{{" + sub.Ratings + "}}",
		on:    dbx.NewExp(column(sub.Ratings, sub.Parent) + " = " + column(sub.Table, "id")),
	})
}

type restaurantRating struct {
	Restaurant string  `db:"restaurant"`
	Count      int     `db:"count"`
	Space      float64 `db:"space"`
	Service    float64 `db:"service"`
	Food       float64 `db:"food"`
	Price      float64 `db:"price"`
}

func (s *Server) ratings(restaurants ...*core.Record) (map[string]restaurantRating, error) {
	return ratingsOf(s, restaurantSubject, restaurants, func(r restaurantRating) string { return r.Restaurant })
}

// ratingsOf reads the stored rating of each parent. A parent without
// reviews has no entry. R has a db field for each score and for the parent
// and count columns.
func ratingsOf[R any](s *Server, sub subject, parents []*core.Record, parentOf func(R) string) (map[string]R, error) {
	if len(parents) == 0 {
		return map[string]R{}, nil
	}
	ids := make([]any, len(parents))
	for i, r := range parents {
		ids[i] = r.Id
	}
	var rows []R
	if err := s.ratingsQuery(sub, ids).All(&rows); err != nil {
		return nil, err
	}
	out := make(map[string]R, len(rows))
	for _, row := range rows {
		out[parentOf(row)] = row
	}
	return out, nil
}

// ratingsQuery reads the values that the triggers of decision 00005 store.
func (s *Server) ratingsQuery(sub subject, ids []any) *dbx.Query {
	columns := []string{column(sub.Ratings, sub.Parent), column(sub.Ratings, "review_count") + " AS [[count]]"}
	for _, name := range sub.Scores {
		columns = append(columns, sub.averageColumn(name))
	}
	return s.app.DB().
		Select(columns...).
		From(sub.Ratings).
		Where(dbx.In(column(sub.Ratings, sub.Parent), ids...)).
		AndWhere(dbx.NewExp(column(sub.Ratings, "rated"))).
		Build()
}

func (r restaurantRating) toAPI() oliveapi.RestaurantRating {
	return oliveapi.RestaurantRating{
		Space: r.Space, Service: r.Service,
		Food: r.Food, Price: r.Price,
	}
}

// mainScoreSort puts parents without reviews last in both directions. Its
// keys are the columns of one index with one direction. See decision 00005.
func (sub subject) mainScoreSort(desc bool) []sortKey {
	missing := "unrated"
	if desc {
		missing = "rated"
	}
	return []sortKey{
		{expr: column(sub.Ratings, missing), desc: desc},
		{expr: column(sub.Ratings, sub.MainScore+"_or_0"), desc: desc},
		{expr: column(sub.Ratings, "reviewers"), desc: desc},
		{expr: column(sub.Ratings, sub.Parent), desc: desc, unique: true},
	}
}

// averageRanges has the filter of each score by its name.
type averageRanges map[string]*oliveapi.AverageRange

// averageFilters joins the ratings for a filter or a sort that needs them.
func (w *where) averageFilters(sub subject, sort string, ranges averageRanges) {
	if sortsBy(sort, sub.MainScore) || slices.ContainsFunc(sub.Scores, func(name string) bool { return ranges[name] != nil }) {
		w.joinRatings(sub)
	}
	for _, name := range sub.Scores {
		w.compare(sub.averageColumn(name), averageComparisons(ranges[name]))
	}
}

// detail returns the detail of a 400 for a NaN value. The spec validation
// can be off. The fingerprint cannot marshal NaN.
func (ranges averageRanges) detail() string {
	for _, name := range slices.Sorted(maps.Keys(ranges)) {
		if slices.ContainsFunc(averageComparisons(ranges[name]), func(c comparison) bool { return math.IsNaN(c.value.(float64)) }) {
			return "The " + name + " filter values must be numbers."
		}
	}
	return ""
}

func averageComparisons(r *oliveapi.AverageRange) []comparison {
	if r == nil {
		return nil
	}
	return comparisons(r.Lt, r.Lte, r.Eq, r.Gte, r.Gt)
}
