import { describe, expect, it } from 'vitest'
import { decideToolUse, recordTestRun, type RunEvent, type ToolUse } from './gate.ts'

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

  it('allows a change under server/ once a failing test is verified', () => {
    expect(decideToolUse(editOf('server/expenses.ts'))).toEqual({ allow: true })
  })

  it.each(['package.json', 'index.html', 'eslint.config.js', 'vite.config.ts', 'tsconfig.app.json'])(
    'denies a change to the non-production file %s, even after red',
    (file) => {
      expect(decideToolUse(editOf(file))).toEqual({
        allow: false,
        reason: expect.stringContaining('only production code under src/ or server/'),
      })
    },
  )

  it('denies a production change after the report was handed back', () => {
    expect(decideToolUse(editOf('src/App.tsx', { phase: 'reported' }))).toEqual({
      allow: false,
      reason: expect.stringContaining('report was already handed back'),
    })
  })

  it.each(['none', 'rejected', 'abandoned'] as const)('denies a production change in a %s run', (phase) => {
    expect(decideToolUse(editOf('src/App.tsx', { phase }))).toEqual({
      allow: false,
      reason: expect.stringContaining(`The run is over (${phase})`),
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

const passedTest: RunEvent = { kind: 'test', passed: true }
const failedTest: RunEvent = { kind: 'test', passed: false }
const change: RunEvent = { kind: 'change' }

describe('Refactoring one step at a time under green', () => {
  it('allows several changes before the target passes for the first time', () => {
    const events = [failedTest, change, change]

    expect(decideToolUse(editOf('src/App.tsx', { events }))).toEqual({ allow: true })
  })

  it('allows a change right after a test run', () => {
    expect(decideToolUse(editOf('src/App.tsx', { events: [change, passedTest] }))).toEqual({ allow: true })
  })

  it('denies a second change under green before the target test runs again', () => {
    const events = [change, passedTest, change]

    expect(decideToolUse(editOf('src/App.tsx', { events }))).toEqual({
      allow: false,
      reason: expect.stringContaining('node tools/tdd-gate/cli.ts test'),
    })
  })

  it('denies any other command until the target test runs again', () => {
    const events = [change, passedTest, change]

    expect(decideToolUse({ ...bashOf('npm run lint'), events })).toEqual({
      allow: false,
      reason: expect.stringContaining('node tools/tdd-gate/cli.ts test'),
    })
  })

  it('allows the target test run after a change under green', () => {
    const events = [change, passedTest, change]

    expect(decideToolUse({ ...bashOf('node tools/tdd-gate/cli.ts test'), events })).toEqual({ allow: true })
  })

  it('allows a change that reverts a refactoring step that went red', () => {
    const events = [change, passedTest, change, failedTest]

    expect(decideToolUse(editOf('src/App.tsx', { events }))).toEqual({ allow: true })
  })
})

describe('Recording a target test run', () => {
  it('records a change made in the same command, before the test result', () => {
    expect(recordTestRun({ events: [], codeChanged: true, passed: true })).toEqual([change, passedTest])
  })

  it('records only the test result when the code did not change', () => {
    expect(recordTestRun({ events: [change, passedTest], codeChanged: false, passed: false })).toEqual([
      change,
      passedTest,
      failedTest,
    ])
  })
})
