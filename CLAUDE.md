# Project Guidelines

## Gherkin Specifications

- Put Gherkin specs (`*.feature` files) in the `features/` directory at the repository root.
- Do not put them under `docs/`.
- Name each file after the feature in kebab-case, for example `features/add-expense.feature`.

## Test-Driven Development Flow

Make the tests pass one at a time. For each test, do these steps in this order:

1. **Find a failing test.** Pick the next failing test. Run only that test, and make sure it fails for the expected reason (for example, a missing element, not a broken setup).
2. **Make it pass.** Write the minimum production code that makes this one test pass. Run the test again and make sure it passes.
3. **Assess refactoring.** Look at the code for refactoring opportunities (names, magic values, duplicated knowledge, structure). Refactor only if it adds value, and keep all tests that passed before still passing. If no refactoring is necessary, say so.
4. **Make sure no other tests pass alongside it.** Run the full suite. Only the target test may change from failing to passing. If a different test that failed before now passes too, the change did more than the target test needed: reduce the change until only the target test passes.

Then do the steps again with the next failing test.

### Running the e2e tests

- Run one test by its line: `npx playwright test e2e/add-expense.spec.ts:54`. Do not use `-g "<test name>"`: it matches parts of names, so "Adding an expense" also runs "The input fields are cleared after adding an expense".
- Run all tests: `npm run test:e2e`.
- `playwright.config.ts` uses `reuseExistingServer: true` on port 5173. If a different project's dev server is already on that port, Playwright tests that server, not this app, and every test fails with "element(s) not found". Before you trust a failure, make sure that the server on port 5173 belongs to this project.
- The Claude Code sandbox does not let the dev server open a port. Run Playwright outside the sandbox.
