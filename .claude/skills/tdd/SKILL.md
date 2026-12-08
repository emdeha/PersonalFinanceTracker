---
name: tdd
description: Drive a code change through test-driven development (test list, one failing test at a time, simplest pass, refactor). Use whenever adding a feature, fixing a bug, or changing behavior in this project, and whenever the user says "TDD", "red-green-refactor", "test first", or asks to make failing tests pass.
---

# Test-Driven Development

This skill codifies TDD as Kent Beck describes it in "Canon TDD" (2023), with the
checks from Robert C. Martin, Martin Fowler, and Mark Seemann. Sources and what each
contributes are in [references/sources.md](references/sources.md).

TDD has two kinds of design decision, and they go in different steps:

- **Interface decisions** (how the behavior is invoked) happen when you write a test.
- **Implementation decisions** (how the behavior works) happen when you refactor.

Mixing them is the root of most TDD mistakes.

To run one cycle on the next failing test in its own context, delegate to the
`tdd-next-test` agent (`.claude/agents/tdd-next-test.md`). It preloads this skill,
does one test, and stops with a report.

## The loop

```
0. Write the test list           (behavior analysis, once, then keep it current)
1. Pick ONE item -> write ONE test -> see it fail for the RIGHT reason   (RED)
2. Simplest code that passes it and all earlier tests                   (GREEN)
3. Assess refactoring, refactor only if it adds value, stay green       (REFACTOR)
4. Run the full suite: only the target test changed state               (GUARD)
5. Cross the item off. List empty? Stop. Else go to 1.
```

Keep the cycle short: minutes, not hours. If you have been red for long, stop and
back up (see "When you get stuck").

### 0. Write the test list

Before any code, write a list of the behaviors the change must have: the basic case
first, then its variants (empty input, boundaries, errors, invalid data), then
existing behavior the change must not break.

- Write behaviors, not implementation ("total shows 0 with no expenses", not "add a
  `useState` for total").
- Keep the list visible (in the task list or a scratch note), and update it as you go.
- Do **not** turn every item into a test now. Beck names this as a mistake: when the
  first test changes your interface, the speculative tests become rework, and you go
  a long time without seeing anything pass.
- In this project, the `features/*.feature` Gherkin scenarios and the e2e specs are a
  ready-made outer test list. Unit-level items go below them.

### 1. RED: one failing test

Pick the next item. Order matters: choose the test that teaches the most about the
design for the least code, usually the simplest case first, and one you can pass
with a small, simple change (see "Transformation priority" below).

Write the test:

- Write it from the assertion backwards: state the expected outcome first, then the
  call, then the setup.
- Test observable behavior through the public interface, not internals.
- Write only enough test to fail. A compile/type error counts as a failure
  (Martin's 2nd law), so stop and make it compile before you add more.
- Every test needs a real assertion. Never write a test without one to gain coverage.

Run **only this test** and check (Seemann's checklist):

- [ ] Did I run it?
- [ ] Did it fail?
- [ ] Did it fail on an **assertion**, not on setup, a missing import, a crash, or a
      wrong server?
- [ ] Did it fail on the assertion I **expected** (the last one, for a new behavior)?

If it fails for the wrong reason, fix the test or add a stub (for example, return
an empty value) until it fails on the assertion. A test that fails for the wrong
reason has not proven anything yet. If it **passes** at once, either the behavior
already exists (cross it off, and note it) or the test is wrong (an assertion that
cannot fail). Find out which before you continue.

### 2. GREEN: the simplest passing code

Write the minimum production code that makes this test and all earlier tests pass.
Pick a strategy from Beck's *TDD by Example*:

| Strategy | When | What |
|---|---|---|
| **Obvious Implementation** | You know the answer and are confident. | Type the real code. If you get a surprise red, drop to a smaller step. |
| **Fake It** | You are not sure, or the step feels large. | Return a constant that passes, then let later tests force the general code. |
| **Triangulate** | You do not see the right generalization. | Add a second example that the fake cannot pass, then generalize. |

Rules while green-ing:

- Do not write code that no failing test demands. New ideas go **on the test list**,
  not into the code.
- Do not refactor yet. "Make it run, then make it right."
- Never delete or weaken an assertion to get green.
- Never copy the actual computed value into the expected value. Work the expected
  value out independently.
- If a new test idea shows that work already done is wrong, decide: push on, or
  revert and start the item again in a different order (Beck's usual advice: start
  over).

#### Transformation priority

When you choose how to pass a test, prefer the simpler transformation (Martin's
Transformation Priority Premise, simplest first):

1. nothing -> nil/empty
2. nil -> constant
3. constant -> more complex constant
4. constant -> variable or argument
5. statement -> more statements
6. unconditional -> `if`
7. scalar -> array
8. array -> container
9. statement -> recursion
10. `if` -> loop
11. expression -> function
12. variable -> assignment (mutation)

If a test seems to need a transformation low on the list, back up and look for a
smaller test that a higher one can pass.

Specific to generic: "as the tests get more specific, the code gets more generic."
If the production code only mirrors the exact examples in the tests (a chain of
`if input === x return y`), it is too specific: generalize.

### 3. REFACTOR: assess, then improve only if it adds value

With all tests green, look at the code you just wrote **and** the code around it,
tests included:

- Names: do they say what the code means?
- Magic values: is a business rule hidden in a literal?
- Duplicated **knowledge**: is the same rule in two places?
- Structure: deep nesting, long functions, mutation.

Then decide and say which:

- **Refactor**: make one small change at a time and run the tests after each one.
  Behavior does not change, and tests do not change except to remove duplication.
  If a test goes red, revert the last change, do not debug forward.
- **No refactoring needed**: say so explicitly and move on.

Do not skip this step. Fowler calls neglecting it the most common way to get TDD
wrong. Also do not over-do it: refactor only as far as this session needs, and do
not abstract too soon. "Duplication is a hint, not a command" (Beck). Wait for the
third instance before you extract an abstraction.

### 4. GUARD: only the target test changed

Run the full suite. Compare with the run before the change:

- The target test went from red to green.
- No earlier green test went red.
- **No other red test went green.** If one did, the change did more than the target
  test needed. Reduce the change until only the target test passes.

The last check is this project's rule. It enforces Martin's third law: no more
production code than the current test needs.

### 5. Next

Cross the item off the list, then add any items you found. Commit at a green point
when it makes sense (a commit before a refactor gives a safe point to go back to).
Stop when the list is empty and all tests pass, or, in Beck's terms, when fear about
the behavior has turned into boredom.

## When you get stuck

Being stuck (red for a long time, or each test forces a large rewrite) usually means
the tests were picked in a bad order or the code is too specific.

1. Revert to the last green state. Do not keep piling code onto a red bar.
2. Pick a smaller or different next test, one a simpler transformation can pass.
3. If the design is in the way, first refactor under green (make the change easy),
   then add the test (make the easy change).

## Fixing a bug with TDD

1. Write a test that reproduces the bug and see it fail on the assertion for the
   reason the bug describes.
2. Make it pass with the smallest fix.
3. Refactor, then run the guard.

## Anti-patterns checklist

| Smell | Fix |
|---|---|
| Writing many tests before making one pass | One test at a time; the rest stay on the list. |
| Test fails because of an import error, a timeout, or a wrong server | Make it fail on the assertion first. |
| Test passes at once and you move on | Find out why. A test you never saw fail proves nothing. |
| Production code no test asked for ("while I'm here") | Put the idea on the test list. |
| Refactoring while red | Get to green first, or revert. |
| Deleting/weakening assertions, or copying actual into expected | Never. Work out the expected value yourself. |
| Testing private methods, call counts, or internal state | Test observable behavior through the public interface. |
| Skipping the refactor assessment | Always assess. Write "no refactoring needed" if that is the answer. |
| Premature abstraction | Wait until duplication of *knowledge* is clear. |
| Long time in red | Revert and take a smaller step. |

## Running tests in this project

- Unit/component (Vitest): `npx vitest run <file>` for one file; `npx vitest run -t "<name>"` for one test.
- E2E (Playwright): one test by line, `npx playwright test e2e/<spec>.ts:<line>`.
  Do not use `-g`, because it matches parts of names. Full suite: `npm run test:e2e`.
- Before you trust an e2e failure, make sure the server on port 5173 belongs to this
  project, and run Playwright outside the sandbox.

## Reporting each cycle

For each test, report in a few lines:

```
Test: <name> (<file>:<line>)
RED:   failed on <assertion> - <expected reason>
GREEN: <strategy: obvious/fake/triangulate> - <what changed>
REFACTOR: <what changed> | no refactoring needed - <why>
GUARD: suite <n> passed / <m> failed; only the target test changed state
```
