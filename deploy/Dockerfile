# syntax=docker/dockerfile:1
# The build context is the root of the repository. See decision 00010.

FROM node:22.23.5-alpine3.24 AS ui
WORKDIR /src
COPY package.json package-lock.json ./
COPY specs/api/sdk/client/typescript/package.json specs/api/sdk/client/typescript/
COPY app/ui/package.json app/ui/
# The root package.json names this workspace. npm ci needs its package.json.
COPY tests/package.json tests/
RUN npm ci --workspace @reviews/sdk --workspace @reviews/ui
COPY specs/api/sdk/client/typescript specs/api/sdk/client/typescript
COPY app/ui app/ui
# vue-tsc also checks the UI tests. They import these files.
COPY specs/api/tag-names.json specs/api/week-starts.json specs/api/
RUN npm run build --workspace @reviews/sdk && npm run build --workspace @reviews/ui

FROM golang:1.27.4-alpine3.24 AS build
WORKDIR /src
COPY go.work go.work.sum ./
COPY app/api/go.mod app/api/go.sum app/api/
COPY specs/api/sdk/server/go/go.mod specs/api/sdk/server/go/go.sum specs/api/sdk/server/go/
RUN cd app/api && go mod download
COPY app/api app/api
COPY specs/api/sdk/server/go specs/api/sdk/server/go
COPY --from=ui /src/app/api/internal/webui/dist app/api/internal/webui/dist
# PocketBase uses a SQLite driver in Go. The build needs no C compiler.
RUN CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /out/olive ./app/api

FROM alpine:3.24.4
RUN apk add --no-cache ca-certificates tzdata \
    && adduser -D -u 10001 reviews \
    && mkdir /pb_data \
    && chown reviews:reviews /pb_data
COPY --from=build /out/olive /usr/local/bin/olive
USER reviews
VOLUME /pb_data
EXPOSE 8090
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s \
    CMD wget -q -O /dev/null http://127.0.0.1:8090/api/health || exit 1
ENTRYPOINT ["olive"]
CMD ["serve", "--http=0.0.0.0:8090", "--dir=/pb_data", "--encryptionEnv=PB_ENCRYPTION_KEY"]
