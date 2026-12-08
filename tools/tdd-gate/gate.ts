export type Phase = 'start' | 'red' | 'reported' | 'none' | 'rejected' | 'abandoned'

export type ToolUse = {
  readonly projectDir: string
  readonly phase: Phase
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

export type FileKind = 'test' | 'process' | 'production' | 'outside'

const matchesAny = (patterns: ReadonlyArray<RegExp>, relativePath: string): boolean =>
  patterns.some((pattern) => pattern.test(relativePath))

export const classifyFile = (projectDir: string, filePath: string): FileKind => {
  if (!filePath.startsWith(`${projectDir}/`)) {
    return 'outside'
  }

  const relativePath = filePath.slice(projectDir.length + 1)
  if (matchesAny(TEST_PATTERNS, relativePath)) {
    return 'test'
  }

  return matchesAny(PROCESS_PATTERNS, relativePath) ? 'process' : 'production'
}

const editedFile = (toolInput: ToolUse['toolInput']): string => {
  const filePath = toolInput['file_path'] ?? toolInput['notebook_path']
  return typeof filePath === 'string' ? filePath : ''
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

  return toolUse.phase === 'red'
    ? ALLOW
    : deny(
        'No failing test is verified yet. Run `node tools/tdd-gate/cli.ts red` (sandbox disabled) first.',
      )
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
  const command = typeof toolInput['command'] === 'string' ? toolInput['command'] : ''
  const brokenRule = COMMAND_RULES.find((rule) => rule.forbidden.test(command))
  return brokenRule ? deny(brokenRule.reason) : ALLOW
}

export const decideToolUse = (toolUse: ToolUse): Decision => {
  if (EDITING_TOOLS.has(toolUse.toolName)) {
    return decideEdit(toolUse)
  }

  return toolUse.toolName === 'Bash' ? decideCommand(toolUse.toolInput) : ALLOW
}
