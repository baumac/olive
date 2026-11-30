package publicapi

import (
	"strings"
	"testing"

	oliveapi "github.com/baumac/olive/specs/api/sdk/server/go"
)

func TestProblemUnexpected(t *testing.T) {
	t.Parallel()
	err := conflictProblem(oliveapi.ProblemCodePhotoLimit, "A sixth photo.").unexpected()
	if err == nil || !strings.Contains(err.Error(), "409") {
		t.Errorf("error %v, want an error with 409", err)
	}
}

func TestProblemBodies(t *testing.T) {
	t.Parallel()
	cases := []struct {
		name string
		got  *problem
		want oliveapi.Problem
	}{
		{"bad request", badRequestProblem("x"), oliveapi.Problem(badRequest("x"))},
		{"not found", notFoundProblem("x"), oliveapi.Problem(notFound("x"))},
		{"not creator", notCreatorProblem("x"), oliveapi.Problem(notCreator("x"))},
		{"conflict", conflictProblem(oliveapi.ProblemCodePhotoLimit, "x"), oliveapi.Problem(conflict(oliveapi.ProblemCodePhotoLimit, "x"))},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			got, want := c.got.body, c.want
			if got.Status != want.Status || got.Title != want.Title || *got.Detail != *want.Detail ||
				(got.Code == nil) != (want.Code == nil) || (got.Code != nil && *got.Code != *want.Code) {
				t.Errorf("problem %+v, want %+v", got, want)
			}
		})
	}
}
