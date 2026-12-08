import { describe, expect, it } from 'vitest'
import { evaluateGuard, selectRedTarget, type TestResult } from './verdicts.ts'

const ASSERTION_FAILURE =
  'Error: \u001b[2mexpect(\u001b[22m\u001b[31mlocator\u001b[39m\u001b[2m).\u001b[22mtoHaveCount\u001b[2m(\u001b[22m\u001b[32mexpected\u001b[39m\u001b[2m)\u001b[22m failed'

const aTest = (overrides?: Partial<TestResult>): TestResult => ({
  runner: 'e2e',
  file: 'e2e/add-expense.spec.ts',
  line: 49,
  title: 'Starting with no expenses',
  status: 'passed',
  failure: '',
  ...overrides,
})

const failing = (overrides?: Partial<TestResult>): TestResult =>
  aTest({ status: 'failed', failure: ASSERTION_FAILURE, ...overrides })

describe('Choosing the failing test to work on', () => {
  it('reports that the list is empty when no test fails', () => {
    expect(selectRedTarget({ results: [aTest(), aTest({ line: 54 })] })).toEqual({ kind: 'none' })
  })

  it('picks the first failing e2e test in file order', () => {
    const results = [
      failing({ line: 79, title: 'decimal' }),
      aTest({ line: 54 }),
      failing({ line: 68, title: 'multiple' }),
    ]

    expect(selectRedTarget({ results })).toEqual({
      kind: 'target',
      test: failing({ line: 68, title: 'multiple' }),
    })
  })

  it('picks e2e failures before Vitest failures', () => {
    const vitestFailure = failing({ runner: 'vitest', file: 'src/App.test.tsx', line: 1, title: 'unit' })
    const e2eFailure = failing({ file: 'e2e/z.spec.ts', line: 90, title: 'e2e' })

    expect(selectRedTarget({ results: [vitestFailure, e2eFailure] })).toEqual({
      kind: 'target',
      test: e2eFailure,
    })
  })

  it.each([
    'Test timeout of 1000ms exceeded.',
    'Error: page.goto: net::ERR_CONNECTION_REFUSED at http://localhost:5173/',
    "SyntaxError: Cannot find module './total.ts'",
  ])('rejects a test that fails without failing an assertion: %s', (failure) => {
    const crash = failing({ failure })

    expect(selectRedTarget({ results: [crash] })).toEqual({
      kind: 'rejected',
      test: crash,
      reason: expect.stringContaining('not on an assertion'),
    })
  })

  it('uses the test the caller asks for, by file and line', () => {
    const results = [failing({ line: 68 }), failing({ line: 79, title: 'decimal' })]

    expect(selectRedTarget({ results, requested: 'e2e/add-expense.spec.ts:79' })).toEqual({
      kind: 'target',
      test: failing({ line: 79, title: 'decimal' }),
    })
  })

  it('rejects a requested test that already passes', () => {
    const results = [aTest({ line: 54 }), failing({ line: 68 })]

    expect(selectRedTarget({ results, requested: 'e2e/add-expense.spec.ts:54' })).toEqual({
      kind: 'rejected',
      test: aTest({ line: 54 }),
      reason: expect.stringContaining('already passes'),
    })
  })

  it('rejects a requested test that does not exist', () => {
    expect(selectRedTarget({ results: [failing()], requested: 'e2e/add-expense.spec.ts:7' })).toEqual({
      kind: 'unknown',
      requested: 'e2e/add-expense.spec.ts:7',
    })
  })
})

describe('Guarding the suite after GREEN', () => {
  const target = failing({ line: 68, title: 'multiple' })
  const passedTarget = aTest({ line: 68, title: 'multiple' })
  const stillRed = failing({ line: 79, title: 'decimal' })
  const alreadyGreen = aTest({ line: 54, title: 'single' })
  const baseline = [alreadyGreen, target, stillRed]

  it('passes when only the target went from failing to passing', () => {
    expect(evaluateGuard({ baseline, after: [alreadyGreen, passedTarget, stillRed], target })).toEqual([])
  })

  it('fails when the target still fails', () => {
    expect(evaluateGuard({ baseline, after: baseline, target })).toEqual([
      expect.stringContaining('target still fails'),
    ])
  })

  it('fails when a passing test now fails', () => {
    const broken = failing({ line: 54, title: 'single' })

    expect(evaluateGuard({ baseline, after: [broken, passedTarget, stillRed], target })).toEqual([
      expect.stringContaining('now fails'),
    ])
  })

  it('fails when another failing test now passes too', () => {
    const alsoGreen = aTest({ line: 79, title: 'decimal' })

    expect(evaluateGuard({ baseline, after: [alreadyGreen, passedTarget, alsoGreen], target })).toEqual([
      expect.stringContaining('reduce the change'),
    ])
  })

  it('fails when a test disappeared or appeared', () => {
    const extra = aTest({ line: 120, title: 'new' })

    expect(evaluateGuard({ baseline, after: [passedTarget, stillRed, extra], target })).toEqual([
      expect.stringContaining('disappeared'),
      expect.stringContaining('appeared'),
    ])
  })
})
