import { relative } from 'node:path'
import type { TestResult } from './verdicts.ts'

type ParseOptions = {
  readonly report: unknown
  readonly projectDir: string
}

type JsonObject = Readonly<Record<string, unknown>>

const isObject = (value: unknown): value is JsonObject =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const objectsIn = (value: unknown): ReadonlyArray<JsonObject> =>
  Array.isArray(value) ? value.filter(isObject) : []

const textOf = (value: unknown): string => (typeof value === 'string' ? value : '')

const numberOf = (value: unknown): number => (typeof value === 'number' ? value : 0)

const lastOf = <T,>(items: ReadonlyArray<T>): T | undefined => items[items.length - 1]

const playwrightStatus = (status: string): TestResult['status'] => {
  if (status === 'passed') {
    return 'passed'
  }
  return status === 'skipped' ? 'skipped' : 'failed'
}

const specsIn = (suite: JsonObject): ReadonlyArray<JsonObject> => [
  ...objectsIn(suite['specs']),
  ...objectsIn(suite['suites']).flatMap(specsIn),
]

const fromPlaywrightSpec = (testDir: string) => (spec: JsonObject): TestResult => {
  const lastResult = lastOf(objectsIn(objectsIn(spec['tests'])[0]?.['results'])) ?? {}
  const status = playwrightStatus(textOf(lastResult['status']))
  return {
    runner: 'e2e',
    file: testDir ? `${testDir}/${textOf(spec['file'])}` : textOf(spec['file']),
    line: numberOf(spec['line']),
    title: textOf(spec['title']),
    status,
    failure: objectsIn(lastResult['errors'])
      .map((error) => textOf(error['message']))
      .join('\n'),
  }
}

export const parsePlaywrightReport = (options: ParseOptions): ReadonlyArray<TestResult> => {
  const { report, projectDir } = options
  if (!isObject(report) || !isObject(report['config']) || !Array.isArray(report['suites'])) {
    throw new Error('The e2e output is not a Playwright JSON report.')
  }

  const testDir = relative(projectDir, textOf(report['config']['rootDir']))
  return objectsIn(report['suites']).flatMap(specsIn).map(fromPlaywrightSpec(testDir))
}

const vitestStatus = (status: string): TestResult['status'] => {
  if (status === 'passed') {
    return 'passed'
  }
  return status === 'failed' ? 'failed' : 'skipped'
}

const fromVitestFile = (projectDir: string) => (testFile: JsonObject): ReadonlyArray<TestResult> => {
  const file = relative(projectDir, textOf(testFile['name']))
  const assertions = objectsIn(testFile['assertionResults'])

  if (assertions.length === 0 && textOf(testFile['status']) === 'failed') {
    return [
      { runner: 'vitest', file, line: 0, title: '(file failed to load)', status: 'failed', failure: textOf(testFile['message']) },
    ]
  }

  return assertions.map((assertion) => ({
    runner: 'vitest',
    file,
    line: numberOf(isObject(assertion['location']) ? assertion['location']['line'] : 0),
    title: textOf(assertion['fullName']),
    status: vitestStatus(textOf(assertion['status'])),
    failure: (Array.isArray(assertion['failureMessages']) ? assertion['failureMessages'] : []).map(textOf).join('\n'),
  }))
}

export const parseVitestReport = (options: ParseOptions): ReadonlyArray<TestResult> => {
  const { report, projectDir } = options
  if (!isObject(report) || !Array.isArray(report['testResults'])) {
    throw new Error('The unit output is not a Vitest JSON report.')
  }

  return objectsIn(report['testResults']).flatMap(fromVitestFile(projectDir))
}
