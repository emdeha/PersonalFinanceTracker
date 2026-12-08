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

## TDD gate (`tools/tdd-gate`)

The `tdd-next-test` agent is enforced by hooks in its own frontmatter (`.claude/agents/tdd-next-test.md`). They run only while that agent runs. The rules are deterministic code, not instructions:

| When | Hook | Rule |
|---|---|---|
| The agent runs `node tools/tdd-gate/cli.ts red` | (CLI) | Runs both suites (baseline), picks the first failing test (e2e in file order, then Vitest), runs it alone again, and accepts it only if it fails on an assertion. Runs once per agent run. |
| Edit / Write / MultiEdit / NotebookEdit | `PreToolUse` | Production files are denied until RED is verified. Tests and process files (`.claude/`, `tools/tdd-gate/`, `.tdd-gate/`, `CLAUDE.md`) are always denied. |
| Bash | `PreToolUse` | `git commit`/`git push`, `playwright -g/--grep`, and any command that touches `.tdd-gate/` are denied. |
| Agent hands back its report (`SubagentHandback`) or stops (`Stop`, runs as `SubagentStop`) | `PreToolUse` / `Stop` | Runs both suites again: only the target may go from failing to passing. Test and process file hashes must be unchanged. `tsc -b` and lint must pass. The report must have every required line and name the verified target. If any check fails, the report is not delivered and the agent cannot stop. |

- Run state is in `.tdd-gate/` (gitignored). Each finished run is archived as `.tdd-gate/runs/<agent_id>.json` with its verdict (`green-verified`, `none`, `rejected`, `abandoned`). Read it to check an agent's report.
- In this app, a subagent delivers its report with the `SubagentHandback` tool **before** it stops. A `Stop` hook alone runs too late to hold the report back, so the gate also checks the hand-back call.
- The gate fails closed: if the hook script crashes, the tool call is denied or the stop is blocked.
- The gate supports one `tdd-next-test` run at a time. A second, parallel run takes over `.tdd-gate/agent`.
- The gate's own tests: `npx vitest run -c tools/tdd-gate/vitest.config.ts`. The app's Vitest config excludes `tools/`, so they are not part of the TDD list.
- Project agent hooks are skipped until the folder is trusted in Claude Code.
