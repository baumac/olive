package publicapi

import (
	"encoding/json"
	"net/http"

	oliveapi "github.com/baumac/olive/specs/api/sdk/server/go"
)

const problemContentType = "application/problem+json"

func newProblem(status int, detail string) oliveapi.Problem {
	p := oliveapi.Problem{Type: "about:blank", Title: http.StatusText(status), Status: status}
	if detail != "" {
		p.Detail = &detail
	}
	return p
}

// writeProblem writes an error response outside the strict handler.
func writeProblem(w http.ResponseWriter, p oliveapi.Problem) {
	w.Header().Set("Content-Type", problemContentType)
	w.WriteHeader(p.Status)
	_ = json.NewEncoder(w).Encode(p)
}

func badRequest(detail string) oliveapi.BadRequestApplicationProblemPlusJSONResponse {
	return oliveapi.BadRequestApplicationProblemPlusJSONResponse(newProblem(http.StatusBadRequest, detail))
}

func forbidden(code oliveapi.ProblemCode, detail string) oliveapi.ForbiddenApplicationProblemPlusJSONResponse {
	p := newProblem(http.StatusForbidden, detail)
	p.Code = &code
	return oliveapi.ForbiddenApplicationProblemPlusJSONResponse(p)
}

// notCreator is the 403 of a user who does not own the resource.
func notCreator(detail string) oliveapi.ForbiddenApplicationProblemPlusJSONResponse {
	return forbidden(oliveapi.ProblemCodeNotCreator, detail)
}

func notFound(detail string) oliveapi.NotFoundApplicationProblemPlusJSONResponse {
	return oliveapi.NotFoundApplicationProblemPlusJSONResponse(newProblem(http.StatusNotFound, detail))
}

func conflict(code oliveapi.ProblemCode, detail string) oliveapi.ConflictApplicationProblemPlusJSONResponse {
	p := newProblem(http.StatusConflict, detail)
	p.Code = &code
	return oliveapi.ConflictApplicationProblemPlusJSONResponse(p)
}

// propertyConflict names the request property that causes the conflict.
func propertyConflict(code oliveapi.ProblemCode, property, detail string) oliveapi.ConflictApplicationProblemPlusJSONResponse {
	p := conflict(code, detail)
	p.Property = &property
	return p
}

// placeConflict names the restaurant that has the place ID of the request.
func placeConflict(restaurantID string) oliveapi.ConflictApplicationProblemPlusJSONResponse {
	p := propertyConflict(oliveapi.ProblemCodePlaceTaken, "location", "Another restaurant has this place.")
	p.Restaurant = &restaurantID
	return p
}

func unprocessable(errs fieldErrors) oliveapi.UnprocessableContentApplicationProblemPlusJSONResponse {
	p := newProblem(http.StatusUnprocessableEntity, "The request body has invalid properties.")
	list := []oliveapi.ValidationError(errs)
	p.Errors = &list
	return oliveapi.UnprocessableContentApplicationProblemPlusJSONResponse(p)
}

type fieldErrors []oliveapi.ValidationError

func (e *fieldErrors) add(property, message string) {
	*e = append(*e, oliveapi.ValidationError{Property: property, Message: message})
}
