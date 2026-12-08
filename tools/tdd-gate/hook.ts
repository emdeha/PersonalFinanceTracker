import { readFileSync } from 'node:fs'
import { decideToolUse, type Decision } from './gate.ts'
import {
  archiveRun,
  changedFiles,
  failedChecks,
  hashProjectFiles,
  loadRun,
  productionChangedSinceLastLook,
  projectRootOf,
  readProductionSources,
  rememberAgent,
  runAllTests,
  saveRun,
} from './io.ts'
import { decideStop, type GreenEvidence, type RunState } from './stop.ts'

type HookInput = Readonly<Record<string, unknown>>

const readInput = (): HookInput => {
  const parsed: unknown = JSON.parse(readFileSync(0, 'utf8'))
  return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed) ? { ...parsed } : {}
}

const textOf = (value: unknown): string => (typeof value === 'string' ? value : '')

const objectOf = (value: unknown): Readonly<Record<string, unknown>> =>
  typeof value === 'object' && value !== null && !Array.isArray(value) ? { ...value } : {}

const projectDirOf = (input: HookInput): string => projectRootOf(textOf(input['cwd']) || process.cwd())

const agentIdOf = (input: HookInput): string => textOf(input['agent_id']) || 'main-session'

const denyTool = (reason: string): void => {
  console.log(
    JSON.stringify({
      hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: reason },
    }),
  )
}

const blockStop = (reason: string): void => {
  console.log(JSON.stringify({ decision: 'block', reason }))
}

const HANDBACK_TOOL = 'SubagentHandback'

const preTool = async (input: HookInput): Promise<void> => {
  const projectDir = projectDirOf(input)
  const agentId = agentIdOf(input)
  rememberAgent({ projectDir, agentId })
  const run = withObservedChange({ projectDir, run: loadRun({ projectDir, agentId }) })

  if (textOf(input['tool_name']) === HANDBACK_TOOL) {
    const report = textOf(objectOf(input['tool_input'])['message'])
    const decision = await verifyReport({ projectDir, run, report })
    if (!decision.allow) {
      denyTool(`[tdd-gate] Your report cannot go out yet:\n${decision.reason}`)
    }
    return
  }

  const decision = decideToolUse({
    projectDir,
    phase: run.phase,
    events: run.events,
    toolName: textOf(input['tool_name']),
    toolInput: objectOf(input['tool_input']),
  })
  if (!decision.allow) {
    denyTool(`[tdd-gate] ${decision.reason}`)
  }
}

const withObservedChange = (options: { readonly projectDir: string; readonly run: RunState }): RunState => {
  const { projectDir, run } = options
  if (run.phase !== 'red' || !productionChangedSinceLastLook(projectDir)) {
    return run
  }

  const changed: RunState = { ...run, events: [...run.events, { kind: 'change' }] }
  saveRun({ projectDir, run: changed })
  return changed
}

const collectEvidence = async (options: { readonly projectDir: string; readonly run: RunState }): Promise<GreenEvidence> => {
  const { projectDir, run } = options
  return {
    after: await runAllTests(projectDir),
    changedFiles: changedFiles({ before: run.fileHashes, after: hashProjectFiles(projectDir) }),
    productionSources: readProductionSources(projectDir),
    failedChecks: failedChecks(projectDir),
  }
}

const verdictOf = (run: RunState): string => {
  if (run.phase === 'red') {
    return 'green-verified'
  }
  return run.phase === 'start' ? 'stopped-before-red' : run.phase
}

const verifyReport = async (options: {
  readonly projectDir: string
  readonly run: RunState
  readonly report: string
}): Promise<Decision> => {
  const { projectDir, run, report } = options
  const evidence = run.phase === 'red' ? await collectEvidence({ projectDir, run }) : undefined
  const decision = decideStop({ run, evidence, lastMessage: report })

  if (decision.allow && run.phase !== 'reported') {
    const closed: RunState = run.phase === 'red' ? { ...run, phase: 'reported' } : run
    saveRun({ projectDir, run: closed })
    archiveRun({ projectDir, run: closed, verdict: verdictOf(run) })
  }
  return decision
}

const stop = async (input: HookInput): Promise<void> => {
  const projectDir = projectDirOf(input)
  const run = withObservedChange({ projectDir, run: loadRun({ projectDir, agentId: agentIdOf(input) }) })
  const decision = await verifyReport({ projectDir, run, report: textOf(input['last_assistant_message']) })
  if (!decision.allow) {
    blockStop(`[tdd-gate] You may not stop yet:\n${decision.reason}`)
  }
}

const mode = process.argv[2]

try {
  const input = readInput()
  if (mode === 'pre-tool') {
    await preTool(input)
  } else if (mode === 'stop') {
    await stop(input)
  } else {
    throw new Error(`Unknown hook mode "${mode ?? ''}".`)
  }
} catch (error) {
  const message = `[tdd-gate] The gate failed, so it fails closed: ${error instanceof Error ? error.message : String(error)}`
  if (mode === 'stop') {
    blockStop(message)
  } else {
    denyTool(message)
  }
}
