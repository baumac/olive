package publicapi

import (
	"github.com/pocketbase/dbx"
	validation "github.com/pocketbase/ozzo-validation/v4"
	"github.com/pocketbase/pocketbase/core"
)

// guardReviewScores rejects a change of the reviews collection that drops a
// score. SQLite refuses it while the rating triggers use the column. See
// decision 00005.
func guardReviewScores(app core.App, sub subject) {
	app.OnCollectionValidate(sub.Reviews).BindFunc(func(e *core.CollectionEvent) error {
		var triggers bool
		err := e.App.DB().NewQuery("SELECT EXISTS (SELECT 1 FROM {{sqlite_master}} WHERE [[type]] = 'trigger' AND [[tbl_name]] = {:table} AND [[name]] LIKE '%rating\\_%' ESCAPE '\\')").
			Bind(dbx.Params{"table": sub.Reviews}).Row(&triggers)
		if err != nil {
			return err
		}
		if !triggers {
			return e.Next()
		}
		for _, name := range sub.Scores {
			if e.Collection.Fields.GetByName(name) == nil {
				return validation.Errors{"fields": validation.NewError("validation_review_scores", "The rating triggers of the "+sub.Reviews+
					" table use the "+name+" field. A migration must drop the triggers first. See decision 00005.")}
			}
		}
		return e.Next()
	})
}
