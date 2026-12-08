export type Phase = 'start' | 'red' | 'reported' | 'none' | 'rejected' | 'abandoned'

export type RunEvent = { readonly kind: 'change' } | { readonly kind: 'test'; readonly passed: boolean }

export type ToolUse = {
  readonly projectDir: string
  readonly phase: Phase
  readonly events?: ReadonlyArray<RunEvent>
  readonly toolName: string
  readonly toolInput: Readonly<Record<string, unknown>>
}

export type Decision =
  | { readonly allow: true }
  | { readonly allow: false; readonly reason: string }

const ALLOW: Decision = { allow: true }

const deny = (reason: string): Decision => ({ allow: false, reason })

const TEST_PATTERNS: ReadonlyArray<RegExp> = [
  /^e2e\//,
  /^features\//,
  /\.(test|spec)\.[cm]?[jt]sx?$/,
  /^vitest\.setup\.ts$/,
  /^playwright\.config\.ts$/,
]

const PROCESS_PATTERNS: ReadonlyArray<RegExp> = [
  /^\.claude\//,
  /^tools\/tdd-gate\//,
  /^\.tdd-gate\//,
  /^CLAUDE\.md$/,
]

const EDITING_TOOLS: ReadonlySet<string> = new Set(['Edit', 'MultiEdit', 'Write', 'NotebookEdit'])

const PRODUCTION_PATTERNS: ReadonlyArray<RegExp> = [/^src\//, /^server\//]

export type FileKind = 'test' | 'process' | 'production' | 'other' | 'outside'

const matchesAny = (patterns: ReadonlyArray<RegExp>, relativePath: string): boolean =>
  patterns.some((pattern) => pattern.test(relativePath))

export const classifyFile = (projectDir: string, filePath: string): FileKind =>
  filePath.startsWith(`${projectDir}/`) ? classifyRelativePath(filePath.slice(projectDir.length + 1)) : 'outside'

export const classifyRelativePath = (relativePath: string): FileKind => {
  if (matchesAny(TEST_PATTERNS, relativePath)) {
    return 'test'
  }

  if (matchesAny(PROCESS_PATTERNS, relativePath)) {
    return 'process'
  }

  return matchesAny(PRODUCTION_PATTERNS, relativePath) ? 'production' : 'other'
}

const editedFile = (toolInput: ToolUse['toolInput']): string => {
  const filePath = toolInput['file_path'] ?? toolInput['notebook_path']
  return typeof filePath === 'string' ? filePath : ''
}

const decideProductionEdit = (phase: Phase): Decision => {
  switch (phase) {
    case 'red':
      return ALLOW
    case 'start':
      return deny('No failing test is verified yet. Run `node tools/tdd-gate/cli.ts red` (sandbox disabled) first.')
    case 'reported':
      return deny('Your report was already handed back. The run is finished: do not change code after it.')
    case 'none':
    case 'rejected':
    case 'abandoned':
      return deny(`The run is over (${phase}). Report and stop.`)
  }
}

const decideEdit = (toolUse: ToolUse): Decision => {
  const kind = classifyFile(toolUse.projectDir, editedFile(toolUse.toolInput))

  if (kind === 'outside') {
    return ALLOW
  }
  if (kind === 'test') {
    return deny('Tests are read-only for tdd-next-test. If you think the test is wrong, stop and report why.')
  }
  if (kind === 'process') {
    return deny('This file controls the TDD process. tdd-next-test may not change it.')
  }
  if (kind === 'other') {
    return deny('GREEN changes only production code under src/ or server/. If the test needs more, stop and report why.')
  }

  return decideProductionEdit(toolUse.phase)
}

type CommandRule = {
  readonly forbidden: RegExp
  readonly reason: string
}

const COMMAND_RULES: ReadonlyArray<CommandRule> = [
  {
    forbidden: /\bgit\s+(commit|push)\b/,
    reason: 'tdd-next-test does not commit or push. Suggest a commit message in the report.',
  },
  {
    forbidden: /\bplaywright\b.*\s(-g|--grep)\b/,
    reason: 'Run one e2e test by line (`npx playwright test e2e/<spec>.ts:<line>`), never with -g/--grep.',
  },
  {
    forbidden: /\.tdd-gate\b/,
    reason: 'The gate state belongs to tools/tdd-gate/cli.ts. Do not read or change it with shell commands.',
  },
]

const decideCommand = (toolInput: ToolUse['toolInput']): Decision => {
  const command = commandOf(toolInput)
  const brokenRule = COMMAND_RULES.find((rule) => rule.forbidden.test(command))
  return brokenRule ? deny(brokenRule.reason) : ALLOW
}

const TARGET_TEST_COMMAND = /\btools\/tdd-gate\/cli\.ts\s+test\b/

export const hasPassed = (events: ReadonlyArray<RunEvent>): boolean =>
  events.some((event) => event.kind === 'test' && event.passed)

const hasUnverifiedChangeUnderGreen = (events: ReadonlyArray<RunEvent>): boolean =>
  hasPassed(events) && events[events.length - 1]?.kind === 'change'

const commandOf = (toolInput: ToolUse['toolInput']): string =>
  typeof toolInput['command'] === 'string' ? toolInput['command'] : ''

const isGuardedTool = (toolUse: ToolUse): boolean =>
  EDITING_TOOLS.has(toolUse.toolName) ||
  (toolUse.toolName === 'Bash' && !TARGET_TEST_COMMAND.test(commandOf(toolUse.toolInput)))

export const decideToolUse = (toolUse: ToolUse): Decision => {
  if (toolUse.phase === 'red' && hasUnverifiedChangeUnderGreen(toolUse.events ?? []) && isGuardedTool(toolUse)) {
    return deny(
      'You changed production code after the target passed. Run `node tools/tdd-gate/cli.ts test` (sandbox disabled) before the next step: one refactoring step, then one test run.',
    )
  }

  if (EDITING_TOOLS.has(toolUse.toolName)) {
    return decideEdit(toolUse)
  }

  return toolUse.toolName === 'Bash' ? decideCommand(toolUse.toolInput) : ALLOW
}

export const recordTestRun = (options: {
  readonly events: ReadonlyArray<RunEvent>
  readonly codeChanged: boolean
  readonly passed: boolean
}): ReadonlyArray<RunEvent> => {
  const { events, codeChanged, passed } = options
  const testRun: RunEvent = { kind: 'test', passed }
  return codeChanged ? [...events, { kind: 'change' }, testRun] : [...events, testRun]
}
