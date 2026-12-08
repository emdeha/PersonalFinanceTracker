# Project Guidelines

## Gherkin Specifications

- Put Gherkin specs (`*.feature` files) in the `features/` directory at the repository root.
- Do not put them under `docs/`.
- Name each file after the feature in kebab-case, for example `features/add-expense.feature`.

## Running the e2e tests

- Run one test by its line: `npx playwright test e2e/add-expense.spec.ts:54`. Do not use `-g "<test name>"`: it matches parts of names, so "Adding an expense" also runs "The input fields are cleared after adding an expense".
- Run all tests: `npm run test:e2e`.
- `playwright.config.ts` uses `reuseExistingServer: true` on port 5173. If a different project's dev server is already on that port, Playwright tests that server, not this app, and every test fails with "element(s) not found". Before you trust a failure, make sure that the server on port 5173 belongs to this project.
- The Claude Code sandbox does not let the dev server open a port. Run Playwright outside the sandbox.
