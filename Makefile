.PHONY: install dev-frontend dev-backend build check test-e2e generate

install:
	cd frontend && npm ci
	cd backend && go mod download

dev-frontend:
	cd frontend && npm run dev

dev-backend:
	cd backend && go run ./cmd/api

build:
	mkdir -p backend/build
	cd backend && go build -o build/two-to-api ./cmd/api
	cd frontend && npm run build

check:
	cd backend && go vet ./...
	cd backend && go test ./...
	cd frontend && npm run format:check
	cd frontend && npm run typecheck

test-e2e:
	cd frontend && npm run test:e2e

# Generated outputs are committed; protoc is only needed when editing a contract.
generate:
	mkdir -p .bin backend/internal/gen frontend/src/shared/api/generated
	GOBIN="$(CURDIR)/.bin" go install google.golang.org/protobuf/cmd/protoc-gen-go@v1.36.12
	protoc -I backend/proto \
		--plugin=protoc-gen-go="$(CURDIR)/.bin/protoc-gen-go" \
		--go_out=backend/internal/gen \
		--go_opt=module=github.com/zxh3032/Two-To/backend/internal/gen \
		--plugin=protoc-gen-ts_proto="$(CURDIR)/frontend/node_modules/.bin/protoc-gen-ts_proto" \
		--ts_proto_out=frontend/src/shared/api/generated \
		--ts_proto_opt=onlyTypes=true,useJsonName=true \
		backend/proto/system.proto
