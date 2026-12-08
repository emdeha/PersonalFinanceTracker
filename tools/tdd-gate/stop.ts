import type { Decision, Phase } from './gate.ts'
import type { TestResult } from './verdicts.ts'

export type RunState = {
  readonly agentId: string
  readonly phase: Phase
  readonly target?: TestResult
  readonly baseline: ReadonlyArray<TestResult>
  readonly testHashes: Readonly<Record<string, string>>
  readonly note: string
}

export type GreenEvidence = {
  readonly guardViolations: ReadonlyArray<string>
  readonly changedTestFiles: ReadonlyArray<string>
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

const evidenceProblems = (evidence: GreenEvidence | undefined): ReadonlyArray<string> =>
  evidence
    ? [
        ...evidence.guardViolations,
        ...evidence.changedTestFiles.map((file) => `${file} was changed. Tests and process files are read-only: restore it.`),
        ...evidence.failedChecks.map((check) => `${check} failed. Fix it.`),
      ]
    : ['The guard could not collect evidence.']

const reportProblems = (options: { readonly target: TestResult; readonly lastMessage: string }): ReadonlyArray<string> => {
  const { target, lastMessage } = options
  const location = `${target.file}:${target.line}`
  const missingLines = REPORT_LINES.filter((prefix) => !hasLine(lastMessage, prefix)).map(
    (prefix) => `The report has no "${prefix}" line.`,
  )
  const testLine = lastMessage.split('\n').find((line) => line.trimStart().startsWith('Test:')) ?? ''

  return testLine.includes(location)
    ? missingLines
    : [...missingLines, `The report "Test:" line must name the verified target ${location}.`]
}

const decideRedStop = (options: StopOptions): Decision => {
  const { run, evidence, lastMessage } = options
  if (!run.target) {
    return decisionFrom(['The run is in RED but has no target. Run the red step again.'])
  }

  return decisionFrom([...evidenceProblems(evidence), ...reportProblems({ target: run.target, lastMessage })])
}

const requireMessage = (options: { readonly lastMessage: string; readonly marker: string }): Decision =>
  decisionFrom(
    options.lastMessage.includes(options.marker) ? [] : [`The report must say "${options.marker}".`],
  )

export const decideStop = (options: StopOptions): Decision => {
  const { run, lastMessage } = options

  switch (run.phase) {
    case 'start':
      return decisionFrom(['No failing test was verified. Run `node tools/tdd-gate/cli.ts red` (sandbox disabled).'])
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
