import { describe, expect, it } from 'vitest'
import { decideStop, type GreenEvidence, type RunState } from './stop.ts'
import type { TestResult } from './verdicts.ts'

const target: TestResult = {
  runner: 'e2e',
  file: 'e2e/add-expense.spec.ts',
  line: 68,
  title: 'Adding multiple expenses',
  status: 'failed',
  failure: 'Error: expect(locator).toHaveCount(expected) failed',
}

const redRun = (overrides?: Partial<RunState>): RunState => ({
  agentId: 'agent-1',
  phase: 'red',
  target,
  baseline: [target],
  testHashes: { 'e2e/add-expense.spec.ts': 'abc' },
  note: '',
  ...overrides,
})

const cleanEvidence = (overrides?: Partial<GreenEvidence>): GreenEvidence => ({
  guardViolations: [],
  changedTestFiles: [],
  failedChecks: [],
  ...overrides,
})

const COMPLETE_REPORT = [
  'Test: Adding multiple expenses (e2e/add-expense.spec.ts:68)',
  'RED:      failed on toHaveCount - only one row',
  'GREEN:    obvious - src/App.tsx keeps a list',
  'REFACTOR: no refactoring needed - already small',
  'GUARD:    e2e 4/10, vitest 1/1; only the target changed state',
  'CHECKS:   tsc ok, lint ok',
  'Next on the list: Adding an expense with a decimal amount (e2e/add-expense.spec.ts:79)',
  'Suggested commit: feat: add multiple expenses',
].join('\n')

describe('Deciding whether tdd-next-test may stop', () => {
  it('blocks a stop before the red step ran', () => {
    const decision = decideStop({ run: redRun({ phase: 'start' }), lastMessage: COMPLETE_REPORT })

    expect(decision).toEqual({ allow: false, reason: expect.stringContaining('cli.ts red') })
  })

  it('allows a stop after a verified red, a clean guard and a complete report', () => {
    const decision = decideStop({ run: redRun(), evidence: cleanEvidence(), lastMessage: COMPLETE_REPORT })

    expect(decision).toEqual({ allow: true })
  })

  it('blocks a stop while the guard finds problems, and lists every problem', () => {
    const evidence = cleanEvidence({
      guardViolations: ['The target still fails: expected 2 rows'],
      changedTestFiles: ['e2e/add-expense.spec.ts'],
      failedChecks: ['npm run lint'],
    })

    const decision = decideStop({ run: redRun(), evidence, lastMessage: COMPLETE_REPORT })

    expect(decision).toEqual({ allow: false, reason: expect.stringContaining('The target still fails') })
    expect(decision).toEqual({ allow: false, reason: expect.stringContaining('e2e/add-expense.spec.ts was changed') })
    expect(decision).toEqual({ allow: false, reason: expect.stringContaining('npm run lint failed') })
  })

  it('blocks a stop when the report misses a required line', () => {
    const report = COMPLETE_REPORT.replace(/^REFACTOR:.*$/m, '')

    const decision = decideStop({ run: redRun(), evidence: cleanEvidence(), lastMessage: report })

    expect(decision).toEqual({ allow: false, reason: expect.stringContaining('REFACTOR:') })
  })

  it('blocks a stop when the report names a different test than the verified target', () => {
    const report = COMPLETE_REPORT.replace('add-expense.spec.ts:68)', 'add-expense.spec.ts:79)')

    const decision = decideStop({ run: redRun(), evidence: cleanEvidence(), lastMessage: report })

    expect(decision).toEqual({ allow: false, reason: expect.stringContaining('e2e/add-expense.spec.ts:68') })
  })

  it('allows a stop after the report was already verified and handed back', () => {
    const run = redRun({ phase: 'reported' })

    expect(decideStop({ run, lastMessage: '' })).toEqual({ allow: true })
  })

  it('allows a stop when the list is empty and the report says so', () => {
    const run = redRun({ phase: 'none', target: undefined })

    expect(decideStop({ run, lastMessage: 'No failing tests on the list' })).toEqual({ allow: true })
  })

  it.each([
    ['rejected', 'The red step rejected the test'],
    ['abandoned', 'out of reach'],
  ] as const)('allows a %s run to stop when the report says where it stopped', (phase, note) => {
    const run = redRun({ phase, note })

    expect(decideStop({ run, lastMessage: `Stopped at RED: ${note}` })).toEqual({ allow: true })
    expect(decideStop({ run, lastMessage: 'All done!' })).toEqual({
      allow: false,
      reason: expect.stringContaining('Stopped at'),
    })
  })
})
