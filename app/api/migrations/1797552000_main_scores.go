package migrations

import (
	"slices"
	"strings"

	"github.com/pocketbase/pocketbase/core"
	m "github.com/pocketbase/pocketbase/migrations"
)

func init() {
	m.Register(mainScoresUp, mainScoresDown)
}

// mainScore is the score that the UI shows first. See decision 00005.
type mainScore struct {
	subjectKind
	score string
}

func mainScores() []mainScore {
	return []mainScore{{restaurantKind, "food"}, {recipeKind, "taste"}, {pantryItemKind, "taste"}}
}

// mainScoresUp removes the overall. The ratings table replaces the overall
// table and sorts by the main score.
func mainScoresUp(app core.App) error {
	for _, k := range mainScores() {
		if err := execAll(app, slices.Concat(
			k.dropReviewTriggers(k.reviewTriggers),
			k.dropParentTriggers(),
			k.ratingsTables(),
			[]string{"INSERT INTO {{" + k.ratingsTable() + "}} (" + k.ratingColumns() + ") SELECT " + k.ratingColumns() + " FROM {{" + k.overallTable() + "}}"},
			k.dropOverall(),
			k.ratingsParentTriggers(),
			k.ratingsReviewTriggers(),
		)...); err != nil {
			return err
		}
		reviews, err := app.FindCollectionByNameOrId(k.reviews)
		if err != nil {
			return err
		}
		for name, columns := range k.reviewIndexes() {
			reviews.AddIndex(name, false, columns, "")
		}
		if err := app.Save(reviews); err != nil {
			return err
		}
	}
	return nil
}

func mainScoresDown(app core.App) error {
	for _, k := range mainScores() {
		reviews, err := app.FindCollectionByNameOrId(k.reviews)
		if err != nil {
			return err
		}
		for name := range k.reviewIndexes() {
			reviews.RemoveIndex(name)
		}
		if err := app.Save(reviews); err != nil {
			return err
		}
		overall, parent := "{{"+k.overallTable()+"}}", "[["+k.parent+"]]"
		if err := execAll(app, slices.Concat(
			k.dropReviewTriggers(k.ratingTriggers()),
			k.dropParentTriggers(),
			[]string{"DROP TABLE {{" + k.ratingsTable() + "}}"},
			k.overallTables(),
			[]string{
				"INSERT INTO " + overall + " (" + parent + ") SELECT [[id]] FROM {{" + k.parents + "}}",
				"UPDATE " + overall + " SET (" + k.overallColumns() + ") = (" + k.byReviewer("", overall+"."+parent) + ")",
			},
			k.parentTriggers(),
			k.overallTriggers(),
		)...); err != nil {
			return err
		}
	}
	return nil
}

func (k mainScore) ratingsTable() string {
	return k.parent + "_ratings"
}

// ratingTriggers is the name prefix of the triggers on the reviews.
func (k mainScore) ratingTriggers() string {
	return strings.TrimSuffix(k.reviewTriggers, "_overall") + "_rating"
}

// ratingColumns are the stored columns of the ratings table.
func (k mainScore) ratingColumns() string {
	return "[[" + k.parent + "]], " + k.ratingValues()
}

// ratingValues are the values of byReviewerScores in the same order.
func (k mainScore) ratingValues() string {
	return "[[reviewers]], [[review_count]], [[" + strings.Join(k.scores, "]], [[") + "]]"
}

// ratingsTables makes the averages of each parent. A parent has all averages
// or none. SQLite uses an index on columns for a row value range, but not an
// index on expressions.
func (k mainScore) ratingsTables() []string {
	table, index := "{{"+k.ratingsTable()+"}}", "idx_"+k.ratingsTable()+"_"+k.score
	columns := "[[" + k.score + "_or_0]], [[reviewers]], [[" + k.parent + "]])"
	return []string{
		"CREATE TABLE " + table + " ([[" + k.parent + "]] TEXT PRIMARY KEY NOT NULL, " +
			"[[reviewers]] INTEGER NOT NULL DEFAULT 0, [[review_count]] INTEGER NOT NULL DEFAULT 0, " +
			"[[" + strings.Join(k.scores, "]] REAL, [[") + "]] REAL, " +
			"[[unrated]] INTEGER AS ([[" + k.score + "]] IS NULL), [[rated]] INTEGER AS ([[" + k.score + "]] IS NOT NULL), " +
			"[[" + k.score + "_or_0]] REAL AS (COALESCE([[" + k.score + "]], 0))) WITHOUT ROWID",
		"CREATE INDEX {{" + index + "_asc}} ON " + table + " ([[unrated]], " + columns,
		"CREATE INDEX {{" + index + "_desc}} ON " + table + " ([[rated]], " + columns,
	}
}

func (k mainScore) dropOverall() []string {
	index := "DROP INDEX {{idx_" + k.reviews + "_"
	return []string{
		"DROP TABLE {{" + k.overallTable() + "}}",
		index + k.parent + "_overall}}",
		index + "creator_overall}}",
		index + "overall}}",
		"ALTER TABLE {{" + k.reviews + "}} DROP COLUMN [[overall]]",
	}
}

func (k mainScore) dropReviewTriggers(prefix string) []string {
	return []string{
		"DROP TRIGGER {{" + prefix + "_insert}}",
		"DROP TRIGGER {{" + prefix + "_update}}",
		"DROP TRIGGER {{" + prefix + "_delete}}",
	}
}

func (k mainScore) ratingsParentTriggers() []string {
	table, tags, parent := "{{"+k.ratingsTable()+"}}", "{{"+k.tagsTable()+"}}", "[["+k.parent+"]]"
	trigger := "CREATE TRIGGER {{" + k.parent + "_index_"
	return []string{
		trigger + "insert}} AFTER INSERT ON {{" + k.parents + "}} BEGIN " +
			"INSERT INTO " + table + " (" + k.ratingColumns() + ") " + k.byReviewerScores("NEW.[[id]], ", "NEW.[[id]]") + "; " +
			k.insertTags("NEW") + " END",
		trigger + "update}} AFTER UPDATE OF [[tags]] ON {{" + k.parents + "}} WHEN OLD.[[tags]] IS NOT NEW.[[tags]] BEGIN " +
			"DELETE FROM " + tags + " WHERE " + parent + " = OLD.[[id]]; " +
			k.insertTags("NEW") + " END",
		trigger + "delete}} AFTER DELETE ON {{" + k.parents + "}} BEGIN " +
			"DELETE FROM " + table + " WHERE " + parent + " = OLD.[[id]]; " +
			"DELETE FROM " + tags + " WHERE " + parent + " = OLD.[[id]]; END",
	}
}

func (k mainScore) ratingsReviewTriggers() []string {
	trigger, watched := "CREATE TRIGGER {{"+k.ratingTriggers()+"_", k.watchedColumns()
	return []string{
		trigger + "insert}} AFTER INSERT ON {{" + k.reviews + "}} BEGIN " + k.updateRating("NEW") + " END",
		trigger + "update}} AFTER UPDATE OF " + strings.Join(watched, ", ") + " ON {{" + k.reviews + "}} WHEN " + anyChanged(watched) +
			" BEGIN " + k.updateRating("NEW") + " " + k.updateRating("OLD") + " END",
		trigger + "delete}} AFTER DELETE ON {{" + k.reviews + "}} BEGIN " + k.updateRating("OLD") + " END",
	}
}

// updateRating changes no row for a deleted parent.
func (k mainScore) updateRating(row string) string {
	parent := row + ".[[" + k.parent + "]]"
	return "UPDATE {{" + k.ratingsTable() + "}} SET (" + k.ratingValues() + ") = (" + k.byReviewerScores("", parent) + ") " +
		"WHERE [[" + k.parent + "]] = " + parent + ";"
}

// byReviewerScores selects the values of ratingValues for one parent. Each
// creator counts once with the average of the own reviews.
func (k mainScore) byReviewerScores(first, parent string) string {
	outer := []string{"COUNT(*)", "COALESCE(SUM([[reviewer_reviews]]), 0)"}
	inner := []string{"COUNT(*) AS [[reviewer_reviews]]"}
	for _, name := range k.scores {
		outer = append(outer, "ROUND(AVG([["+name+"]]), 1)")
		inner = append(inner, "AVG([["+name+"]]) AS [["+name+"]]")
	}
	return "SELECT " + first + strings.Join(outer, ", ") + " FROM (SELECT " + strings.Join(inner, ", ") +
		" FROM {{" + k.reviews + "}} WHERE [[" + k.reviews + "." + k.parent + "]] = " + parent + " GROUP BY [[creator]])"
}

// reviewIndexes have the keys of the date sort after the main score.
func (k mainScore) reviewIndexes() map[string]string {
	prefix, columns := "idx_"+k.reviews+"_", k.score+", date, created, id"
	return map[string]string{
		prefix + k.parent + "_" + k.score: k.parent + ", " + columns,
		prefix + "creator_" + k.score:     "creator, " + columns,
		prefix + k.score:                  columns,
	}
}
