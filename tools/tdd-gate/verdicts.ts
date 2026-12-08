import { stripVTControlCharacters } from 'node:util'


export type TestResult = {
  readonly runner: 'e2e' | 'vitest'
  readonly file: string
  readonly line: number
  readonly title: string
  readonly status: 'passed' | 'failed' | 'skipped'
  readonly failure: string
}

export type RedVerdict =
  | { readonly kind: 'none' }
  | { readonly kind: 'target'; readonly test: TestResult }
  | { readonly kind: 'rejected'; readonly test: TestResult; readonly reason: string }
  | { readonly kind: 'unknown'; readonly requested: string }

const RUNNER_ORDER: Readonly<Record<TestResult['runner'], number>> = { e2e: 0, vitest: 1 }


const ASSERTION_MARKERS: ReadonlyArray<RegExp> = [
  /\bexpect\(/,
  /\bAssertionError\b/,
  /\bTestingLibraryElementError\b/,
]

const inListOrder = (left: TestResult, right: TestResult): number =>
  RUNNER_ORDER[left.runner] - RUNNER_ORDER[right.runner] ||
  left.file.localeCompare(right.file) ||
  left.line - right.line

const failedOnAssertion = (test: TestResult): boolean => {
  const failure = stripVTControlCharacters(test.failure)
  return ASSERTION_MARKERS.some((marker) => marker.test(failure))
}

const isFailing = (test: TestResult): boolean => test.status === 'failed'

const locationOf = (test: TestResult): string => `${test.file}:${test.line}`

const verifyFailure = (test: TestResult): RedVerdict => {
  if (!isFailing(test)) {
    return { kind: 'rejected', test, reason: `${locationOf(test)} already passes. Nothing to make green.` }
  }

  return failedOnAssertion(test)
    ? { kind: 'target', test }
    : {
        kind: 'rejected',
        test,
        reason: `${locationOf(test)} fails, but not on an assertion. Fix the cause (setup, server, compile error) before TDD can start.`,
      }
}

export const selectRedTarget = (options: {
  readonly results: ReadonlyArray<TestResult>
  readonly requested?: string
}): RedVerdict => {
  const { results, requested } = options
  const ordered = [...results].sort(inListOrder)
  const candidates = requested ? ordered.filter((test) => locationOf(test) === requested) : ordered

  if (requested && candidates.length === 0) {
    return { kind: 'unknown', requested }
  }

  const firstFailing = candidates.find(isFailing)
  if (firstFailing) {
    return verifyFailure(firstFailing)
  }

  return requested ? verifyFailure(candidates[0]) : { kind: 'none' }
}

const identityOf = (test: TestResult): string =>
  `${test.runner} ${locationOf(test)} "${test.title}"`

const indexByIdentity = (tests: ReadonlyArray<TestResult>): ReadonlyMap<string, TestResult> =>
  new Map(tests.map((test) => [identityOf(test), test]))

const describeStateChange = (options: {
  readonly before: TestResult
  readonly after: TestResult | undefined
  readonly targetIdentity: string
}): ReadonlyArray<string> => {
  const { before, after, targetIdentity } = options
  const identity = identityOf(before)

  if (!after) {
    return [`${identity} disappeared from the suite.`]
  }
  if (identity === targetIdentity) {
    return isFailing(after) ? [`The target still fails: ${stripVTControlCharacters(after.failure)}`] : []
  }
  if (!isFailing(before) && isFailing(after)) {
    return [`${identity} passed before and now fails.`]
  }
  if (isFailing(before) && !isFailing(after)) {
    return [`${identity} also went green. The change does more than the target needs: reduce the change.`]
  }
  return []
}

export const evaluateGuard = (options: {
  readonly baseline: ReadonlyArray<TestResult>
  readonly after: ReadonlyArray<TestResult>
  readonly target: TestResult
}): ReadonlyArray<string> => {
  const { baseline, after, target } = options
  const afterByIdentity = indexByIdentity(after)
  const baselineByIdentity = indexByIdentity(baseline)
  const targetIdentity = identityOf(target)

  const changes = baseline.flatMap((before) =>
    describeStateChange({ before, after: afterByIdentity.get(identityOf(before)), targetIdentity }),
  )
  const appeared = after
    .filter((test) => !baselineByIdentity.has(identityOf(test)))
    .map((test) => `${identityOf(test)} appeared in the suite. tdd-next-test does not add tests.`)

  return [...changes, ...appeared]
}
