import { stripVTControlCharacters } from 'node:util'
import { classifyRelativePath, type Decision, type Phase, type RunEvent } from './gate.ts'
import { findStyleViolations } from './style.ts'
import { evaluateGuard, selectRedTarget, type TestResult } from './verdicts.ts'

export type RunState = {
  readonly agentId: string
  readonly phase: Phase
  readonly target?: TestResult
  readonly baseline: ReadonlyArray<TestResult>
  readonly fileHashes: Readonly<Record<string, string>>
  readonly productionSources: Readonly<Record<string, string>>
  readonly events: ReadonlyArray<RunEvent>
  readonly note: string
}

export type GreenEvidence = {
  readonly after: ReadonlyArray<TestResult>
  readonly changedFiles: ReadonlyArray<string>
  readonly productionSources: Readonly<Record<string, string>>
  readonly failedChecks: ReadonlyArray<string>
}

type StopOptions = {
  readonly run: RunState
  readonly evidence?: GreenEvidence
  readonly lastMessage: string
}

const REPORT_LINES: ReadonlyArray<string> = [
  'Test:',
  'RED:',
  'GREEN:',
  'REFACTOR:',
  'GUARD:',
  'CHECKS:',
  'Next on the list:',
  'Suggested commit:',
]

const ESCAPE_HATCH =
  'If you cannot finish, run `node tools/tdd-gate/cli.ts abandon "<reason>"` and report "Stopped at <step>: <reason>".'

const decisionFrom = (problems: ReadonlyArray<string>): Decision =>
  problems.length === 0
    ? { allow: true }
    : { allow: false, reason: [...problems.map((problem) => `- ${problem}`), ESCAPE_HATCH].join('\n') }

const hasLine = (message: string, prefix: string): boolean =>
  message.split('\n').some((line) => line.trimStart().startsWith(prefix))

const locationOf = (test: TestResult): string => `${test.file}:${test.line}`

const lineStartingWith = (message: string, prefix: string): string =>
  message.split('\n').find((line) => line.trimStart().startsWith(prefix)) ?? ''

const changedFileProblems = (evidence: GreenEvidence): ReadonlyArray<string> =>
  evidence.changedFiles
    .filter((file) => classifyRelativePath(file) !== 'production')
    .map((file) => `${file} was changed. Only src/ and server/ may change: restore it.`)

const formatProblems = (options: { readonly target: TestResult; readonly lastMessage: string }): ReadonlyArray<string> => {
  const { target, lastMessage } = options
  const missingLines = REPORT_LINES.filter((prefix) => !hasLine(lastMessage, prefix)).map(
    (prefix) => `The report has no "${prefix}" line.`,
  )

  return lineStartingWith(lastMessage, 'Test:').includes(locationOf(target))
    ? missingLines
    : [...missingLines, `The report "Test:" line must name the verified target ${locationOf(target)}.`]
}

const failedMatcher = (target: TestResult): string =>
  /\.((?:not\.)?to\w+)\(/.exec(stripVTControlCharacters(target.failure))?.[1] ?? ''

const redLineProblems = (options: { readonly target: TestResult; readonly lastMessage: string }): ReadonlyArray<string> => {
  const matcher = failedMatcher(options.target)
  return matcher === '' || lineStartingWith(options.lastMessage, 'RED:').includes(matcher)
    ? []
    : [`The "RED:" line must name the assertion that failed: ${matcher}.`]
}

const countFor = (options: { readonly after: ReadonlyArray<TestResult>; readonly runner: TestResult['runner'] }): string => {
  const tests = options.after.filter((test) => test.runner === options.runner)
  return `${options.runner} ${tests.filter((test) => test.status === 'passed').length}/${tests.length}`
}

const guardLineProblems = (options: { readonly after: ReadonlyArray<TestResult>; readonly lastMessage: string }): ReadonlyArray<string> => {
  const expected = `${countFor({ after: options.after, runner: 'e2e' })}, ${countFor({ after: options.after, runner: 'vitest' })}`
  return lineStartingWith(options.lastMessage, 'GUARD:').includes(expected)
    ? []
    : [`The "GUARD:" line must give the real counts: ${expected}.`]
}

const nextTestOf = (after: ReadonlyArray<TestResult>): string => {
  const next = selectRedTarget({ results: after })
  return next.kind === 'target' || next.kind === 'rejected' ? locationOf(next.test) : 'none'
}

const nextLineProblems = (options: { readonly after: ReadonlyArray<TestResult>; readonly lastMessage: string }): ReadonlyArray<string> => {
  const next = nextTestOf(options.after)
  return lineStartingWith(options.lastMessage, 'Next on the list:').includes(next)
    ? []
    : [`The "Next on the list:" line must name the real next failing test: "${next}".`]
}

const unnamedFileProblems = (options: { readonly evidence: GreenEvidence; readonly lastMessage: string }): ReadonlyArray<string> =>
  options.evidence.changedFiles
    .filter((file) => classifyRelativePath(file) === 'production')
    .filter((file) => !options.lastMessage.includes(file))
    .map((file) => `The report does not name the changed file ${file}.`)

const refactoringSteps = (events: ReadonlyArray<RunEvent>): number => {
  const firstPass = events.findIndex((event) => event.kind === 'test' && event.passed)
  return firstPass < 0 ? 0 : events.slice(firstPass).filter((event) => event.kind === 'change').length
}

const lastChangeVerified = (events: ReadonlyArray<RunEvent>): boolean => {
  const last = events[events.length - 1]
  return last?.kind === 'test' && last.passed
}

const refactorProblems = (options: { readonly events: ReadonlyArray<RunEvent>; readonly lastMessage: string }): ReadonlyArray<string> => {
  const steps = refactoringSteps(options.events)
  const saysNoRefactoring = /no refactoring needed/i.test(lineStartingWith(options.lastMessage, 'REFACTOR:'))
  const verification = lastChangeVerified(options.events)
    ? []
    : ['Your last change was not followed by a passing `node tools/tdd-gate/cli.ts test` run.']

  if (steps > 0 && saysNoRefactoring) {
    return [...verification, `The "REFACTOR:" line says "no refactoring needed", but you made ${steps} refactoring step(s) after the target passed.`]
  }
  if (steps === 0 && !saysNoRefactoring) {
    return [...verification, 'The "REFACTOR:" line describes a refactoring, but there was no change after the target passed. Say "no refactoring needed - <why>".']
  }
  return verification
}

const decideRedStop = (options: StopOptions): Decision => {
  const { run, evidence, lastMessage } = options
  if (!run.target) {
    return decisionFrom(['The run is in RED but has no target. Run the red step again.'])
  }
  if (!evidence) {
    return decisionFrom(['The guard could not collect evidence.'])
  }

  const target = run.target
  const { after } = evidence
  return decisionFrom([
    ...evaluateGuard({ baseline: run.baseline, after, target }),
    ...changedFileProblems(evidence),
    ...evidence.failedChecks.map((check) => `${check} failed. Fix it.`),
    ...findStyleViolations({ before: run.productionSources, after: evidence.productionSources }),
    ...formatProblems({ target, lastMessage }),
    ...redLineProblems({ target, lastMessage }),
    ...guardLineProblems({ after, lastMessage }),
    ...nextLineProblems({ after, lastMessage }),
    ...unnamedFileProblems({ evidence, lastMessage }),
    ...refactorProblems({ events: run.events, lastMessage }),
  ])
}

const requireMessage = (options: { readonly lastMessage: string; readonly marker: string }): Decision =>
  decisionFrom(
    options.lastMessage.includes(options.marker) ? [] : [`The report must say "${options.marker}".`],
  )

export const decideStop = (options: StopOptions): Decision => {
  const { run, lastMessage } = options

  switch (run.phase) {
    case 'start':
      return lastMessage.includes('Stopped at')
        ? { allow: true }
        : decisionFrom(['No failing test was verified. Run `node tools/tdd-gate/cli.ts red` (sandbox disabled).'])
    case 'red':
      return decideRedStop(options)
    case 'reported':
      return { allow: true }
    case 'none':
      return requireMessage({ lastMessage, marker: 'No failing tests on the list' })
    case 'rejected':
    case 'abandoned':
      return requireMessage({ lastMessage, marker: 'Stopped at' })
  }
}
