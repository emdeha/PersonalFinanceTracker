import { describe, expect, it } from 'vitest'
import type { RunEvent } from './gate.ts'
import { decideStop, type GreenEvidence, type RunState } from './stop.ts'
import type { TestResult } from './verdicts.ts'

const MATCHER_FAILURE = 'Error: expect(locator).toHaveCount(expected) failed\nExpected: 2\nReceived: 1'

const e2eTest = (overrides?: Partial<TestResult>): TestResult => ({
  runner: 'e2e',
  file: 'e2e/add-expense.spec.ts',
  line: 54,
  title: 'Adding an expense',
  status: 'passed',
  failure: '',
  ...overrides,
})

const single = e2eTest()
const target = e2eTest({ line: 68, title: 'Adding multiple expenses', status: 'failed', failure: MATCHER_FAILURE })
const targetPassing = e2eTest({ line: 68, title: 'Adding multiple expenses' })
const decimal = e2eTest({ line: 79, title: 'decimal', status: 'failed', failure: 'Error: expect(x).toHaveText() failed' })
const unit: TestResult = { ...e2eTest(), runner: 'vitest', file: 'src/App.test.tsx', line: 5, title: 'App renders Home' }

const BEFORE_SOURCE = 'const total = 0\n'
const AFTER_SOURCE = 'const total = 0\nconst expenses: ReadonlyArray<string> = []\n'

const change: RunEvent = { kind: 'change' }
const passedTest: RunEvent = { kind: 'test', passed: true }

const redRun = (overrides?: Partial<RunState>): RunState => ({
  agentId: 'agent-1',
  phase: 'red',
  target,
  baseline: [single, target, decimal, unit],
  fileHashes: {},
  productionSources: { 'src/App.tsx': BEFORE_SOURCE },
  events: [change, passedTest],
  note: '',
  ...overrides,
})

const greenEvidence = (overrides?: Partial<GreenEvidence>): GreenEvidence => ({
  after: [single, targetPassing, decimal, unit],
  changedFiles: ['src/App.tsx'],
  productionSources: { 'src/App.tsx': AFTER_SOURCE },
  failedChecks: [],
  ...overrides,
})

const REPORT_LINES = {
  test: 'Test: Adding multiple expenses (e2e/add-expense.spec.ts:68)',
  red: 'RED:      failed on toHaveCount - only one row',
  green: 'GREEN:    obvious - src/App.tsx keeps a list',
  refactor: 'REFACTOR: no refactoring needed - already small',
  guard: 'GUARD:    e2e 2/3, vitest 1/1; only the target changed state',
  checks: 'CHECKS:   tsc ok, lint ok',
  next: 'Next on the list: decimal (e2e/add-expense.spec.ts:79)',
  commit: 'Suggested commit: feat: add multiple expenses',
}

const reportWith = (overrides?: Partial<typeof REPORT_LINES>): string =>
  Object.values({ ...REPORT_LINES, ...overrides }).join('\n')

const stopRed = (options?: {
  readonly run?: Partial<RunState>
  readonly evidence?: Partial<GreenEvidence>
  readonly report?: string
}) =>
  decideStop({
    run: redRun(options?.run),
    evidence: greenEvidence(options?.evidence),
    lastMessage: options?.report ?? reportWith(),
  })

const blockedFor = (reasonPart: string) => ({ allow: false, reason: expect.stringContaining(reasonPart) })

describe('Deciding whether tdd-next-test may hand back its report', () => {
  it('allows a verified green with a report that matches the evidence', () => {
    expect(stopRed()).toEqual({ allow: true })
  })

  it('blocks before the red step ran', () => {
    expect(decideStop({ run: redRun({ phase: 'start' }), lastMessage: reportWith() })).toEqual(blockedFor('cli.ts red'))
  })

  it('allows an honest early stop before the red step ran', () => {
    const lastMessage = 'Stopped at RED: the red step could not start'

    expect(decideStop({ run: redRun({ phase: 'start' }), lastMessage })).toEqual({ allow: true })
  })

  it('blocks while the target still fails', () => {
    expect(stopRed({ evidence: { after: [single, target, decimal, unit] } })).toEqual(
      blockedFor('The target still fails'),
    )
  })

  it('blocks when another test changed state', () => {
    const decimalPassing = { ...decimal, status: 'passed' as const, failure: '' }

    expect(stopRed({ evidence: { after: [single, targetPassing, decimalPassing, unit] } })).toEqual(
      blockedFor('reduce the change'),
    )
  })

  it.each(['package.json', 'e2e/add-expense.spec.ts', '.claude/agents/tdd-next-test.md'])(
    'blocks when %s changed',
    (file) => {
      expect(stopRed({ evidence: { changedFiles: ['src/App.tsx', file] } })).toEqual(
        blockedFor(`${file} was changed`),
      )
    },
  )

  it('blocks when a check fails', () => {
    expect(stopRed({ evidence: { failedChecks: ['npm run lint'] } })).toEqual(blockedFor('npm run lint failed'))
  })

  it('blocks when the evidence is missing', () => {
    expect(decideStop({ run: redRun(), lastMessage: reportWith() })).toEqual(blockedFor('could not collect evidence'))
  })
})

describe('Checking the report against the evidence', () => {
  it('blocks a report without a required line', () => {
    expect(stopRed({ report: reportWith({ refactor: '' }) })).toEqual(blockedFor('no "REFACTOR:" line'))
  })

  it('blocks a report that names a different test than the verified target', () => {
    const report = reportWith({ test: 'Test: decimal (e2e/add-expense.spec.ts:79)' })

    expect(stopRed({ report })).toEqual(blockedFor('must name the verified target e2e/add-expense.spec.ts:68'))
  })

  it('blocks a RED line that does not name the assertion that failed', () => {
    expect(stopRed({ report: reportWith({ red: 'RED: it failed' }) })).toEqual(blockedFor('toHaveCount'))
  })

  it('blocks a GUARD line whose counts differ from the real run', () => {
    const report = reportWith({ guard: 'GUARD: e2e 3/3, vitest 1/1; only the target changed state' })

    expect(stopRed({ report })).toEqual(blockedFor('e2e 2/3, vitest 1/1'))
  })

  it('blocks a "Next on the list" line that is not the real next failing test', () => {
    expect(stopRed({ report: reportWith({ next: 'Next on the list: none' }) })).toEqual(
      blockedFor('e2e/add-expense.spec.ts:79'),
    )
  })

  it('expects "none" as the next test when nothing fails any more', () => {
    const run = { baseline: [single, target, unit] }
    const evidence = { after: [single, targetPassing, unit] }
    const guard = 'GUARD: e2e 2/2, vitest 1/1; only the target changed state'

    expect(stopRed({ run, evidence, report: reportWith({ guard, next: 'Next on the list: none' }) })).toEqual({
      allow: true,
    })
    expect(stopRed({ run, evidence, report: reportWith({ guard }) })).toEqual(blockedFor('"none"'))
  })

  it('blocks a report that does not name a changed production file', () => {
    const evidence = {
      changedFiles: ['src/App.tsx', 'src/total.ts'],
      productionSources: { 'src/App.tsx': AFTER_SOURCE, 'src/total.ts': 'export const ZERO = 0\n' },
    }

    expect(stopRed({ evidence })).toEqual(blockedFor('src/total.ts'))
  })
})

describe('Checking the REFACTOR step against what happened', () => {
  it('blocks "no refactoring needed" when code changed after the target passed', () => {
    expect(stopRed({ run: { events: [change, passedTest, change, passedTest] } })).toEqual(
      blockedFor('1 refactoring step'),
    )
  })

  it('allows a refactoring report when each step was followed by a passing test', () => {
    const report = reportWith({ refactor: 'REFACTOR: extracted the total into sumAmounts' })

    expect(stopRed({ run: { events: [change, passedTest, change, passedTest] }, report })).toEqual({ allow: true })
  })

  it('blocks a refactoring report when no code changed after the target passed', () => {
    const report = reportWith({ refactor: 'REFACTOR: extracted the total into sumAmounts' })

    expect(stopRed({ report })).toEqual(blockedFor('no change after the target passed'))
  })

  it('blocks when the last change was not followed by a passing target test', () => {
    expect(stopRed({ run: { events: [change] } })).toEqual(blockedFor('cli.ts test'))
    expect(stopRed({ run: { events: [change, passedTest, change, { kind: 'test', passed: false }] } })).toEqual(
      blockedFor('cli.ts test'),
    )
  })
})

describe('Checking the code style of the added lines', () => {
  it.each([
    ['const total: any = 0', 'any'],
    ['const expense = value as Expense', 'type assertion'],
    ['let total = 0', 'let'],
    ['var total = 0', 'let'],
    ['expenses.push(expense)', 'mutat'],
    ['expenses.splice(0, 1)', 'mutat'],
    ['// add the expense', 'comment'],
    ['const total = 0 // zero', 'comment'],
    ['{/* the list */}', 'comment'],
    ['// @ts-ignore', '@ts-ignore'],
  ])('blocks the added line `%s`', (line, reasonPart) => {
    const evidence = { productionSources: { 'src/App.tsx': `${BEFORE_SOURCE}${line}\n` } }

    expect(stopRed({ evidence })).toEqual(blockedFor(reasonPart))
  })

  it.each([
    "const STATES = ['a', 'b'] as const",
    'const sorted = [...expenses].sort(byName)',
    "const url = 'http://localhost:5173'",
    'const company = anyone',
  ])('allows the added line `%s`', (line) => {
    const evidence = { productionSources: { 'src/App.tsx': `${BEFORE_SOURCE}${line}\n` } }

    expect(stopRed({ evidence })).toEqual({ allow: true })
  })

  it('does not blame lines that were already there before the run', () => {
    const run = { productionSources: { 'src/App.tsx': 'let legacy = 0\n' } }
    const evidence = { productionSources: { 'src/App.tsx': 'let legacy = 0\nconst total = 0\n' } }

    expect(stopRed({ run, evidence })).toEqual({ allow: true })
  })
})

describe('Ending a run without a green target', () => {
  it('allows a stop after the report was already verified and handed back', () => {
    expect(decideStop({ run: redRun({ phase: 'reported' }), lastMessage: '' })).toEqual({ allow: true })
  })

  it('allows a stop when the list is empty and the report says so', () => {
    expect(decideStop({ run: redRun({ phase: 'none' }), lastMessage: 'No failing tests on the list' })).toEqual({
      allow: true,
    })
  })

  it.each(['rejected', 'abandoned'] as const)('allows a %s run to stop when the report says where it stopped', (phase) => {
    const run = redRun({ phase })

    expect(decideStop({ run, lastMessage: 'Stopped at RED: out of reach' })).toEqual({ allow: true })
    expect(decideStop({ run, lastMessage: 'All done!' })).toEqual(blockedFor('Stopped at'))
  })
})
