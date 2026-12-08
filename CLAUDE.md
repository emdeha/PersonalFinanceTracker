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
| The agent runs `node tools/tdd-gate/cli.ts red` | (CLI) | Runs both suites (baseline), picks the first failing test (e2e in file order, then Vitest), runs it alone again, and accepts it only if it fails on an assertion. It also snapshots every project file. Runs once per agent run. |
| The agent runs `node tools/tdd-gate/cli.ts test` | (CLI) | Runs the target alone and records the result in the run's event log. Only this command counts as "the target passed". |
| Before every Edit / Write / MultiEdit / NotebookEdit / Bash / SubagentHandback | `PreToolUse` | Hashes `src/` and `server/`. If they changed since the last look, it records a change in the event log. This also catches edits made through the shell. |
| Edit / Write / MultiEdit / NotebookEdit | `PreToolUse` | Only `src/` and `server/` may change, and only after RED is verified and before the report is handed back. Tests, process files (`.claude/`, `tools/tdd-gate/`, `.tdd-gate/`, `CLAUDE.md`) and all other files are always denied. |
| Bash | `PreToolUse` | `git commit`/`git push`, `playwright -g/--grep`, and any command that touches `.tdd-gate/` are denied. |
| After the target first passed and production code changed again | `PreToolUse` | Every edit and every command except `cli.ts test` is denied until the target runs again: one refactoring step, then one test run. |
| Agent hands back its report (`SubagentHandback`) or stops (`Stop`, runs as `SubagentStop`) | `PreToolUse` / `Stop` | Runs both suites again: only the target may go from failing to passing. Only files under `src/` and `server/` may have changed. `tsc -b` and lint must pass. Added lines must keep the code style (no `any`, `as`, `let`/`var`, mutation, comments, `@ts-ignore`). The last change must be followed by a passing `cli.ts test`. The report must match the evidence: target location, failed matcher, every changed file, real GUARD counts, the real next failing test, and "no refactoring needed" exactly when nothing changed after the target first passed. If any check fails, the report is not delivered and the agent cannot stop. |

- Run state is in `.tdd-gate/` (gitignored). Each finished run is archived as `.tdd-gate/runs/<agent_id>.json` with its verdict (`green-verified`, `none`, `rejected`, `abandoned`). Read it to check an agent's report.
- In this app, a subagent delivers its report with the `SubagentHandback` tool **before** it stops. A `Stop` hook alone runs too late to hold the report back, so the gate also checks the hand-back call.
- The gate fails closed: if the hook script crashes, the tool call is denied or the stop is blocked.
- The gate supports one `tdd-next-test` run at a time. A second, parallel run takes over `.tdd-gate/agent`.
- The gate's own tests: `npx vitest run -c tools/tdd-gate/vitest.config.ts`. The app's Vitest config excludes `tools/` and `.claude/`. Without the `.claude/` exclude, `npx vitest run` also collects the tests of every Claude Code worktree under `.claude/worktrees/`, and the guard counts would be wrong.
- The style check is a line-based scan of the lines added since `red`, not a parser. It can miss a rule that spans lines, and it skips `as` in `import { a as b }`.
- Project agent hooks are skipped until the folder is trusted in Claude Code.
