# Intrinsic Technology Group client platform: API, client portal with the staff console,
# phone app, desktop app. Run `make` to see the commands.
SHELL := /bin/bash
PY := api/.venv/bin/python

.DEFAULT_GOAL := help
.PHONY: help setup dev dev-api dev-portal dev-app app-preview test check check-api check-portal check-mobile check-desktop text-scan seed-demo create-admin gen-api-types e2e e2e-demo

help:            ## Show the commands
	@grep -E '^[a-z0-9-]+: .*##' Makefile | awk -F ':.*## ' '{printf "  make %-15s %s\n", $$1, $$2}'

setup:           ## Install everything (Python 3.11+ and Node.js 22+ are needed)
	python3 -m venv api/.venv
	api/.venv/bin/pip install --quiet --upgrade pip
	api/.venv/bin/pip install --quiet -r api/requirements-dev.txt
	cd portal && npm ci --no-audit --no-fund
	cd mobile && npm ci --no-audit --no-fund
	cd desktop && npm ci --no-audit --no-fund
	@test -f api/.env || cp api/.env.example api/.env
	@echo "Ready. Next: make dev"

dev:             ## Start MongoDB (if there is one), the API on 8100, the portal on 5173 and Expo
	bash scripts/dev.sh

dev-api:         ## Only the API, with sample data kept in memory (no database needed)
	cd api && ENV=local DEMO_MODE=true MONGO_URL=$${MONGO_URL:-memory://} .venv/bin/uvicorn app.main:create_app --factory --reload --host 127.0.0.1 --port 8100

dev-portal:      ## Only the portal (expects the API on 8100)
	cd portal && npm run dev

dev-app:         ## Only the phone app (Expo)
	cd mobile && npx expo start

app-preview:     ## The phone app in a browser on 8090, for developers (expects the API on 8100)
	cd mobile && EXPO_NO_TELEMETRY=1 npx expo export --platform web --output-dir dist-web
	node scripts/preview-app.mjs mobile/dist-web 8090 http://127.0.0.1:8100

test:            ## All automated tests
	cd api && .venv/bin/python -m pytest -q
	cd portal && npm test
	cd mobile && npm test
	cd desktop && npm test

check: check-api check-portal check-mobile check-desktop text-scan   ## Lint, type checks, all tests and the text scan
	@echo "All checks passed."

check-api:       ## API: lint, tests, coverage of at least 85%
	cd api && .venv/bin/ruff check app tests ../scripts/export_openapi.py ../deploy/render/serve.py ../deploy/render/squeeze.py
	cd api && .venv/bin/python -m pytest -q --cov=app --cov-fail-under=85 --cov-report=term:skip-covered

check-portal:    ## Portal: types, lint, tests, production build
	cd portal && npm run typecheck && npm run lint && npm test && npm run build

check-mobile:    ## Phone app: types, lint, tests
	cd mobile && npm run typecheck && npx eslint app src __tests__ && npm test

check-desktop:   ## Desktop app: lint, safety rules
	cd desktop && npm run lint && npm test

text-scan:       ## No short company name, no competitor name, no secret, no forbidden claim
	python3 scripts/check_text.py

seed-demo:       ## EMPTY the database of api/.env and load the sample organization (demo servers only)
	cd api && .venv/bin/python -m app.seed.demo

create-admin:    ## First super administrator of the staff console: make create-admin EMAIL=name@company.com NAME="Full Name"
	@test -n "$(EMAIL)" && test -n "$(NAME)" || { echo 'Usage: make create-admin EMAIL=name@company.com NAME="Full Name"'; exit 2; }
	cd api && .venv/bin/python -m app.manage create-admin --email "$(EMAIL)" --name "$(NAME)"

gen-api-types:   ## Rebuild docs/openapi.json and the TypeScript types of the portal and the app
	cd api && .venv/bin/python ../scripts/export_openapi.py
	cd portal && npm run gen-api-types
	cd mobile && npm run gen-api-types

e2e:             ## Browser checks of the portal and the app against a running local demo: make e2e DEMO_CODE=<code> (see README)
	DEMO_CODE="$(DEMO_CODE)" python3 scripts/portal_e2e.py
	DEMO_CODE="$(DEMO_CODE)" python3 scripts/app_e2e.py
	DEMO_CODE="$(DEMO_CODE)" python3 scripts/keyboard_check.py

e2e-demo:        ## The same checks against the one-address review demo on 10000 (deploy/render/README.md): make e2e-demo DEMO_CODE=<code>
	DEMO_CODE="$(DEMO_CODE)" PORTAL_URL=http://127.0.0.1:10000 python3 scripts/portal_e2e.py
	DEMO_CODE="$(DEMO_CODE)" APP_URL=http://127.0.0.1:10000/app API_URL=http://127.0.0.1:10000 python3 scripts/app_e2e.py
	DEMO_CODE="$(DEMO_CODE)" PORTAL_URL=http://127.0.0.1:10000 python3 scripts/keyboard_check.py
	DEMO_CODE="$(DEMO_CODE)" python3 scripts/demo_e2e.py
