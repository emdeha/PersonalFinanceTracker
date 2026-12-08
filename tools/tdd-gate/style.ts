type StyleRule = {
  readonly broken: ReadonlyArray<RegExp>
  readonly rule: string
}

const STYLE_RULES: ReadonlyArray<StyleRule> = [
  { broken: [/[:<,|(]\s*any\b/, /\bas\s+any\b/, /\bany\s*\[\]/], rule: 'no `any` types' },
  { broken: [/\bas\s+(?!const\b)[A-Za-z_{[(]/], rule: 'no type assertions (`as`)' },
  { broken: [/\b(let|var)\s+[\w{[]/], rule: 'no `let`/`var`: use const and immutable data' },
  {
    broken: [/(?<!\])\.(push|pop|shift|unshift|splice|sort|reverse|fill|copyWithin)\(/, /\bObject\.assign\(/, /\bdelete\s+\w/],
    rule: 'no mutation: build a new value instead',
  },
  { broken: [/^\s*\/\//, /\s\/\/(\s|$)/, /\/\*/], rule: 'no comments: make the code say it' },
  { broken: [/@ts-(ignore|expect-error|nocheck)/], rule: 'no @ts-ignore' },
]

const SOURCE_FILE = /\.[cm]?[jt]sx?$/

const IMPORT_OR_EXPORT_LIST = /^\s*(import|export)\s*(type\s*)?\{/

const linesOf = (source: string): ReadonlyArray<string> => source.split('\n')

const addedLines = (options: { readonly before: string; readonly after: string }): ReadonlyArray<string> => {
  const remaining = linesOf(options.before).reduce<ReadonlyMap<string, number>>(
    (counts, line) => new Map([...counts, [line, (counts.get(line) ?? 0) + 1]]),
    new Map(),
  )

  return linesOf(options.after).reduce<{ readonly left: ReadonlyMap<string, number>; readonly added: ReadonlyArray<string> }>(
    ({ left, added }, line) => {
      const count = left.get(line) ?? 0
      return count > 0
        ? { left: new Map([...left, [line, count - 1]]), added }
        : { left, added: [...added, line] }
    },
    { left: remaining, added: [] },
  ).added
}

const brokenRules = (line: string): ReadonlyArray<string> =>
  STYLE_RULES.filter(
    ({ broken, rule }) =>
      !(rule.startsWith('no type assertions') && IMPORT_OR_EXPORT_LIST.test(line)) &&
      broken.some((pattern) => pattern.test(line)),
  ).map(({ rule }) => rule)

export const findStyleViolations = (options: {
  readonly before: Readonly<Record<string, string>>
  readonly after: Readonly<Record<string, string>>
}): ReadonlyArray<string> =>
  Object.entries(options.after)
    .filter(([file]) => SOURCE_FILE.test(file))
    .flatMap(([file, source]) =>
      addedLines({ before: options.before[file] ?? '', after: source }).flatMap((line) =>
        brokenRules(line).map((rule) => `${file}: \`${line.trim()}\` - ${rule}.`),
      ),
    )
