import {
  currentAgent,
  hashProjectFiles,
  loadRun,
  productionChangedSinceLastLook,
  readProductionSources,
  rememberProductionFingerprint,
  runAllTests,
  runOneTest,
  saveRun,
} from './io.ts'
import { recordTestRun } from './gate.ts'
import type { RunState } from './stop.ts'
import { selectRedTarget, type RedVerdict, type TestResult } from './verdicts.ts'

const projectDir = process.env['CLAUDE_PROJECT_DIR'] ?? process.cwd()

const fail = (message: string): never => {
  console.error(message)
  process.exit(1)
}

const locationOf = (test: TestResult): string => `${test.file}:${test.line}`

const describeTest = (test: TestResult): string => `"${test.title}" (${locationOf(test)})`

const confirmAlone = async (test: TestResult): Promise<RedVerdict> => {
  const alone = await runOneTest({ projectDir, test })
  const verdict = selectRedTarget({ results: alone, requested: locationOf(test) })
  if (verdict.kind === 'target' && verdict.test.title !== test.title) {
    return { kind: 'rejected', test, reason: `${describeTest(test)} passes when run alone.` }
  }
  return verdict
}

const nextRun = (options: {
  readonly run: RunState
  readonly verdict: RedVerdict
  readonly baseline: ReadonlyArray<TestResult>
}): RunState => {
  const { run, verdict, baseline } = options
  const common = {
    ...run,
    baseline,
    fileHashes: hashProjectFiles(projectDir),
    productionSources: readProductionSources(projectDir),
    events: [],
  }

  switch (verdict.kind) {
    case 'none':
      return { ...common, phase: 'none', note: 'No failing tests on the list' }
    case 'target':
      return { ...common, phase: 'red', target: verdict.test, note: verdict.test.failure }
    case 'rejected':
      return { ...common, phase: 'rejected', target: verdict.test, note: verdict.reason }
    case 'unknown':
      return { ...common, phase: 'rejected', note: `No test at ${verdict.requested}.` }
  }
}

const red = async (requested: string | undefined): Promise<void> => {
  const agentId = currentAgent(projectDir)
  if (!agentId) {
    fail('The red step runs only inside the tdd-next-test agent.')
  }

  const run = loadRun({ projectDir, agentId })
  if (run.phase !== 'start') {
    fail(`The red step already ran for this agent (phase: ${run.phase}). It runs once per test.`)
  }

  const baseline = await runAllTests(projectDir)
  const firstVerdict = selectRedTarget({ results: baseline, requested })
  const verdict = firstVerdict.kind === 'target' ? await confirmAlone(firstVerdict.test) : firstVerdict
  const updated = nextRun({ run, verdict, baseline })
  saveRun({ projectDir, run: updated })
  rememberProductionFingerprint(projectDir)

  const failing = baseline.filter((test) => test.status === 'failed').length
  console.log(`Baseline: ${baseline.length} tests, ${failing} failing.`)
  console.log(`Phase: ${updated.phase}`)
  if (updated.target) {
    console.log(`Target: ${describeTest(updated.target)}`)
  }
  console.log(updated.note)
  if (updated.phase === 'red') {
    console.log('RED is verified. Production files (src/, server/) are now open for edits. Tests stay read-only.')
  }
}

const testTarget = async (): Promise<void> => {
  const run = loadRun({ projectDir, agentId: currentAgent(projectDir) })
  if (run.phase !== 'red' || !run.target) {
    fail(`There is no verified target to test (phase: ${run.phase}).`)
    return
  }

  const target = run.target
  const codeChanged = productionChangedSinceLastLook(projectDir)
  const alone = await runOneTest({ projectDir, test: target })
  const result = alone.find((test) => test.title === target.title && test.line === target.line)
  const passed = result?.status === 'passed'
  saveRun({ projectDir, run: { ...run, events: recordTestRun({ events: run.events, codeChanged, passed }) } })

  console.log(`Target ${describeTest(target)}: ${passed ? 'PASSED' : 'FAILED'}`)
  if (!passed) {
    console.log(result?.failure ?? 'The target did not run.')
  }
}

const abandon = (reason: string | undefined): void => {
  if (!reason) {
    fail('Give the reason: node tools/tdd-gate/cli.ts abandon "<reason>"')
  }
  const agentId = currentAgent(projectDir)
  const run = loadRun({ projectDir, agentId })
  saveRun({ projectDir, run: { ...run, phase: 'abandoned', note: reason ?? '' } })
  console.log(`Run abandoned: ${reason}. Report "Stopped at <step>: <reason>" and list the files you changed.`)
}

const status = (): void => {
  const run = loadRun({ projectDir, agentId: currentAgent(projectDir) })
  console.log(JSON.stringify({ phase: run.phase, target: run.target, note: run.note }, null, 2))
}

const [command, argument] = process.argv.slice(2)

const commands: Readonly<Record<string, () => Promise<void> | void>> = {
  red: () => red(argument),
  test: testTarget,
  abandon: () => abandon(argument),
  status,
}

const chosen = commands[command ?? ''] ?? (() => fail('Usage: node tools/tdd-gate/cli.ts red [file:line] | test | abandon "<reason>" | status'))

await Promise.resolve(chosen()).catch((error: unknown) => fail(error instanceof Error ? error.message : String(error)))
