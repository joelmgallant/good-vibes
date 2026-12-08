.PHONY: help install test e2e build open launch critters clean

help: ## List targets
	@grep -E '^[a-z0-9]+:.*## ' $(MAKEFILE_LIST) | awk -F':.*## ' '{printf "  %-8s %s\n", $$1, $$2}'

node_modules: package.json package-lock.json
	npm install
	@touch node_modules

install: node_modules ## Install dependencies

test: node_modules ## Run the offline test suite
	npm test

e2e: node_modules ## Run browser regression tests in headless Chrome
	npm run test:e2e

build: node_modules ## Fetch feeds and write dist/index.html
	npm run build

open: ## Open the last built page
	open dist/index.html

launch: build open ## Build fresh, then open it

critters: node_modules ## Build the critters page and open it
	node src/build.mjs --profile critters
	open dist/critters/index.html

clean: ## Remove the built page
	rm -rf dist
