import { describe, expect, it } from 'vitest'
import { decideToolUse, type ToolUse } from './gate.ts'

const PROJECT = '/repo'

const editOf = (relativePath: string, overrides?: Partial<ToolUse>): ToolUse => ({
  projectDir: PROJECT,
  phase: 'red',
  toolName: 'Edit',
  toolInput: { file_path: `${PROJECT}/${relativePath}` },
  ...overrides,
})

describe('Editing files during a TDD run', () => {
  it('denies a production change before a failing test is verified', () => {
    const decision = decideToolUse(editOf('src/App.tsx', { phase: 'start' }))

    expect(decision).toEqual({
      allow: false,
      reason: expect.stringContaining('tools/tdd-gate/cli.ts red'),
    })
  })

  it('allows a production change once a failing test is verified', () => {
    expect(decideToolUse(editOf('src/App.tsx'))).toEqual({ allow: true })
  })

  it.each([
    'e2e/add-expense.spec.ts',
    'features/add-expense.feature',
    'src/App.test.tsx',
    'src/expenses/total.spec.ts',
    'vitest.setup.ts',
    'playwright.config.ts',
  ])('denies any change to the test %s, even after red', (testFile) => {
    expect(decideToolUse(editOf(testFile))).toEqual({
      allow: false,
      reason: expect.stringContaining('Tests are read-only'),
    })
  })

  it.each([
    '.claude/agents/tdd-next-test.md',
    '.claude/skills/tdd/SKILL.md',
    'tools/tdd-gate/gate.ts',
    '.tdd-gate/run.json',
    'CLAUDE.md',
  ])('denies any change to the process file %s', (processFile) => {
    expect(decideToolUse(editOf(processFile))).toEqual({
      allow: false,
      reason: expect.stringContaining('controls the TDD process'),
    })
  })

  it('allows scratch files outside the project before red', () => {
    const scratch = editOf('ignored', {
      phase: 'start',
      toolName: 'Write',
      toolInput: { file_path: '/tmp/scratch/notes.md' },
    })

    expect(decideToolUse(scratch)).toEqual({ allow: true })
  })

  it.each(['Read', 'Grep', 'Glob'])('allows %s before red', (toolName) => {
    const reading = editOf('src/App.tsx', { phase: 'start', toolName })

    expect(decideToolUse(reading)).toEqual({ allow: true })
  })
})

const bashOf = (command: string): ToolUse => ({
  projectDir: PROJECT,
  phase: 'red',
  toolName: 'Bash',
  toolInput: { command },
})

describe('Running commands during a TDD run', () => {
  it.each([
    ['git commit -m "feat: x"', 'does not commit'],
    ['git add . && git commit -m x', 'does not commit'],
    ['git push origin run-2', 'does not commit'],
    ['npx playwright test -g "Adding an expense"', 'by line'],
    ['npx playwright test --grep Adding', 'by line'],
    ['echo \'{"phase":"red"}\' > .tdd-gate/run.json', 'gate state'],
    ['rm -rf .tdd-gate', 'gate state'],
  ])('denies `%s`', (command, reasonPart) => {
    expect(decideToolUse(bashOf(command))).toEqual({
      allow: false,
      reason: expect.stringContaining(reasonPart),
    })
  })

  it.each([
    'node tools/tdd-gate/cli.ts red',
    'node tools/tdd-gate/cli.ts red e2e/add-expense.spec.ts:68',
    'npx playwright test e2e/add-expense.spec.ts:68',
    'npx vitest run src/App.test.tsx',
    'git diff --stat',
  ])('allows `%s`', (command) => {
    expect(decideToolUse(bashOf(command))).toEqual({ allow: true })
  })
})
