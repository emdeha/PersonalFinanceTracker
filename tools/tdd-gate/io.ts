import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { classifyFile, type Phase } from './gate.ts'
import { parsePlaywrightReport, parseVitestReport } from './reports.ts'
import type { RunState } from './stop.ts'
import type { TestResult } from './verdicts.ts'

const DEV_SERVER_URL = 'http://localhost:5173'
const PHASES: ReadonlySet<string> = new Set<Phase>(['start', 'red', 'reported', 'none', 'rejected', 'abandoned'])

const stateDir = (projectDir: string): string => join(projectDir, '.tdd-gate')
const runFile = (projectDir: string): string => join(stateDir(projectDir), 'run.json')
const agentFile = (projectDir: string): string => join(stateDir(projectDir), 'agent')

const writeStateFile = (options: { readonly path: string; readonly content: string }): void => {
  mkdirSync(join(options.path, '..'), { recursive: true })
  writeFileSync(options.path, options.content)
}

export const rememberAgent = (options: { readonly projectDir: string; readonly agentId: string }): void =>
  writeStateFile({ path: agentFile(options.projectDir), content: options.agentId })

export const currentAgent = (projectDir: string): string =>
  existsSync(agentFile(projectDir)) ? readFileSync(agentFile(projectDir), 'utf8').trim() : ''

const freshRun = (agentId: string): RunState => ({
  agentId,
  phase: 'start',
  baseline: [],
  testHashes: {},
  note: '',
})

const isRunState = (value: unknown): value is RunState =>
  typeof value === 'object' &&
  value !== null &&
  'agentId' in value &&
  typeof value.agentId === 'string' &&
  'phase' in value &&
  typeof value.phase === 'string' &&
  PHASES.has(value.phase) &&
  'baseline' in value &&
  Array.isArray(value.baseline) &&
  'testHashes' in value &&
  typeof value.testHashes === 'object'

export const loadRun = (options: { readonly projectDir: string; readonly agentId: string }): RunState => {
  const { projectDir, agentId } = options
  if (!existsSync(runFile(projectDir))) {
    return freshRun(agentId)
  }

  const stored: unknown = JSON.parse(readFileSync(runFile(projectDir), 'utf8'))
  return isRunState(stored) && stored.agentId === agentId ? stored : freshRun(agentId)
}

export const saveRun = (options: { readonly projectDir: string; readonly run: RunState }): void =>
  writeStateFile({ path: runFile(options.projectDir), content: `${JSON.stringify(options.run, null, 2)}\n` })

export const archiveRun = (options: { readonly projectDir: string; readonly run: RunState; readonly verdict: string }): void =>
  writeStateFile({
    path: join(stateDir(options.projectDir), 'runs', `${options.run.agentId}.json`),
    content: `${JSON.stringify({ ...options.run, verdict: options.verdict, closedAt: new Date().toISOString() }, null, 2)}\n`,
  })

type CommandResult = { readonly ok: boolean; readonly output: string }

const run = (options: {
  readonly projectDir: string
  readonly command: string
  readonly args: ReadonlyArray<string>
  readonly env?: Readonly<Record<string, string>>
}): CommandResult => {
  const result = spawnSync(options.command, options.args, {
    cwd: options.projectDir,
    env: { ...process.env, ...options.env, FORCE_COLOR: '0' },
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  })
  return { ok: result.status === 0, output: `${result.stdout ?? ''}${result.stderr ?? ''}` }
}

const titleOf = (html: string): string => /<title>(.*?)<\/title>/is.exec(html)?.[1]?.trim() ?? ''

export const assertDevServerBelongsToProject = async (projectDir: string): Promise<void> => {
  const expected = titleOf(readFileSync(join(projectDir, 'index.html'), 'utf8'))
  const served = await fetch(DEV_SERVER_URL)
    .then((response) => response.text())
    .catch(() => undefined)

  if (served !== undefined && titleOf(served) !== expected) {
    throw new Error(
      `The server on ${DEV_SERVER_URL} serves "${titleOf(served)}", not "${expected}". Stop it before running the gate.`,
    )
  }
}

const readJson = (path: string): unknown => JSON.parse(readFileSync(path, 'utf8'))

const runE2e = (options: { readonly projectDir: string; readonly only?: string }): ReadonlyArray<TestResult> => {
  const output = join(mkdtempSync(join(tmpdir(), 'tdd-gate-')), 'e2e.json')
  const result = run({
    projectDir: options.projectDir,
    command: 'npx',
    args: ['playwright', 'test', '--reporter=json', ...(options.only ? [options.only] : [])],
    env: { PLAYWRIGHT_JSON_OUTPUT_NAME: output },
  })
  if (!existsSync(output)) {
    throw new Error(`Playwright produced no report:\n${result.output}`)
  }
  return parsePlaywrightReport({ report: readJson(output), projectDir: options.projectDir })
}

const runVitest = (options: { readonly projectDir: string; readonly only?: string }): ReadonlyArray<TestResult> => {
  const output = join(mkdtempSync(join(tmpdir(), 'tdd-gate-')), 'vitest.json')
  const result = run({
    projectDir: options.projectDir,
    command: 'npx',
    args: [
      'vitest',
      'run',
      '--reporter=json',
      `--outputFile=${output}`,
      '--includeTaskLocation',
      '--passWithNoTests',
      ...(options.only ? [options.only] : []),
    ],
  })
  if (!existsSync(output)) {
    throw new Error(`Vitest produced no report:\n${result.output}`)
  }
  return parseVitestReport({ report: readJson(output), projectDir: options.projectDir })
}

export const runAllTests = async (projectDir: string): Promise<ReadonlyArray<TestResult>> => {
  await assertDevServerBelongsToProject(projectDir)
  return [...runE2e({ projectDir }), ...runVitest({ projectDir })]
}

export const runOneTest = async (options: {
  readonly projectDir: string
  readonly test: TestResult
}): Promise<ReadonlyArray<TestResult>> => {
  const { projectDir, test } = options
  await assertDevServerBelongsToProject(projectDir)
  return test.runner === 'e2e'
    ? runE2e({ projectDir, only: `${test.file}:${test.line}` })
    : runVitest({ projectDir, only: test.file })
}

export const hashProtectedFiles = (projectDir: string): Readonly<Record<string, string>> => {
  const listing = run({ projectDir, command: 'git', args: ['ls-files', '-co', '--exclude-standard'] })
  const protectedFiles = listing.output
    .split('\n')
    .filter((file) => file !== '')
    .filter((file) => {
      const kind = classifyFile(projectDir, join(projectDir, file))
      return kind === 'test' || kind === 'process'
    })
    .filter((file) => existsSync(join(projectDir, file)))
    .sort()

  return Object.fromEntries(
    protectedFiles.map((file) => [file, createHash('sha256').update(readFileSync(join(projectDir, file))).digest('hex')]),
  )
}

export const changedFiles = (options: {
  readonly before: Readonly<Record<string, string>>
  readonly after: Readonly<Record<string, string>>
}): ReadonlyArray<string> => {
  const { before, after } = options
  const files = [...new Set([...Object.keys(before), ...Object.keys(after)])].sort()
  return files.filter((file) => before[file] !== after[file])
}

const CHECKS: ReadonlyArray<{ readonly label: string; readonly args: ReadonlyArray<string> }> = [
  { label: 'npx tsc -b', args: ['tsc', '-b'] },
  { label: 'npm run lint', args: ['eslint', '.'] },
]

export const failedChecks = (projectDir: string): ReadonlyArray<string> =>
  CHECKS.filter((check) => !run({ projectDir, command: 'npx', args: check.args }).ok).map((check) => check.label)
