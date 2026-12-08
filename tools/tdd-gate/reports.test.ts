import { describe, expect, it } from 'vitest'
import { parsePlaywrightReport, parseVitestReport } from './reports.ts'

const PROJECT = '/repo'

const playwrightSpec = (overrides?: {
  readonly title?: string
  readonly line?: number
  readonly status?: string
  readonly errors?: ReadonlyArray<string>
}) => ({
  title: overrides?.title ?? 'Adding an expense',
  file: 'add-expense.spec.ts',
  line: overrides?.line ?? 54,
  tests: [
    {
      results: [
        {
          status: overrides?.status ?? 'passed',
          errors: (overrides?.errors ?? []).map((message) => ({ message })),
        },
      ],
    },
  ],
})

const playwrightReport = (specs: ReadonlyArray<ReturnType<typeof playwrightSpec>>) => ({
  config: { rootDir: `${PROJECT}/e2e` },
  suites: [{ specs: [], suites: [{ title: 'Feature: Add an expense', specs }] }],
})

describe('Reading a Playwright JSON report', () => {
  it('lists every spec with its project-relative file, line and status', () => {
    const report = playwrightReport([
      playwrightSpec(),
      playwrightSpec({ title: 'Adding multiple expenses', line: 68, status: 'failed', errors: ['Error: expect(x) failed'] }),
    ])

    expect(parsePlaywrightReport({ report, projectDir: PROJECT })).toEqual([
      { runner: 'e2e', file: 'e2e/add-expense.spec.ts', line: 54, title: 'Adding an expense', status: 'passed', failure: '' },
      {
        runner: 'e2e',
        file: 'e2e/add-expense.spec.ts',
        line: 68,
        title: 'Adding multiple expenses',
        status: 'failed',
        failure: 'Error: expect(x) failed',
      },
    ])
  })

  it('treats a timed-out test as failing', () => {
    const report = playwrightReport([playwrightSpec({ status: 'timedOut', errors: ['Test timeout of 1000ms exceeded.'] })])

    expect(parsePlaywrightReport({ report, projectDir: PROJECT })).toEqual([
      expect.objectContaining({ status: 'failed', failure: 'Test timeout of 1000ms exceeded.' }),
    ])
  })

  it('refuses a report that is not a Playwright JSON report', () => {
    expect(() => parsePlaywrightReport({ report: { nope: true }, projectDir: PROJECT })).toThrow(
      'not a Playwright JSON report',
    )
  })
})

const vitestFile = (overrides?: Record<string, unknown>) => ({
  name: `${PROJECT}/src/App.test.tsx`,
  status: 'passed',
  message: '',
  assertionResults: [
    { fullName: 'App renders Home', status: 'passed', location: { line: 5, column: 3 }, failureMessages: [] },
  ],
  ...overrides,
})

describe('Reading a Vitest JSON report', () => {
  it('lists every test with its project-relative file, line and status', () => {
    const report = {
      testResults: [
        vitestFile({
          assertionResults: [
            { fullName: 'App renders Home', status: 'passed', location: { line: 5, column: 3 }, failureMessages: [] },
            {
              fullName: 'App shows total',
              status: 'failed',
              location: { line: 11, column: 3 },
              failureMessages: ['AssertionError: expected 0 to be 5'],
            },
            { fullName: 'App later', status: 'pending', location: { line: 15, column: 3 }, failureMessages: [] },
          ],
        }),
      ],
    }

    expect(parseVitestReport({ report, projectDir: PROJECT })).toEqual([
      { runner: 'vitest', file: 'src/App.test.tsx', line: 5, title: 'App renders Home', status: 'passed', failure: '' },
      {
        runner: 'vitest',
        file: 'src/App.test.tsx',
        line: 11,
        title: 'App shows total',
        status: 'failed',
        failure: 'AssertionError: expected 0 to be 5',
      },
      { runner: 'vitest', file: 'src/App.test.tsx', line: 15, title: 'App later', status: 'skipped', failure: '' },
    ])
  })

  it('reports a test file that fails to load as one failing entry', () => {
    const report = {
      testResults: [vitestFile({ status: 'failed', message: 'Failed to resolve import "./total"', assertionResults: [] })],
    }

    expect(parseVitestReport({ report, projectDir: PROJECT })).toEqual([
      {
        runner: 'vitest',
        file: 'src/App.test.tsx',
        line: 0,
        title: '(file failed to load)',
        status: 'failed',
        failure: 'Failed to resolve import "./total"',
      },
    ])
  })

  it('refuses a report that is not a Vitest JSON report', () => {
    expect(() => parseVitestReport({ report: 'garbage', projectDir: PROJECT })).toThrow('not a Vitest JSON report')
  })
})
