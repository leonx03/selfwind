# Bug: the plan reviewer never sees the tests that read the files a plan changes

## Goal

Plan 0055 told task t1 to add the `selfwind language` line right after the `selfwind repos` line in `docs/commands.md`. But `test/readme.test.ts` reads that file through `new URL('../docs/commands.md', import.meta.url)` and checks that the `selfwind start` line comes next. No task owned that test, the plan reviewer saw only the files the tasks own, and the checkpoint ran only its proof tests. So the break first showed in the ship suite, and the owner was asked to make a routine fix. The goal names two ways to prevent this. The first is already on main: plan 0076 (`src/shipfix.ts`, called from `shipIt` in `src/cmd/start.ts`) gives a red ship suite one builder fix task in the plan's worktree and stops only when that task fails. 0076 shipped at 2026-12-05T03:12Z, about ten hours after 0055 went red at its ship on 2026-12-04, around 17:40Z. That is why 0055 still stopped. This plan builds the second way. Before the build, the plan reviewer's prompt also shows every test file that no task owns and that names a file a task owns. It shows them under a section `Tests that read these files`, with a line saying that a task which changes such a file keeps each of those tests green: it owns the test too, or its rules hold what the test checks. A test file counts as such a reader when a quoted string in it names the owned file, either from the folder of the test file (`./` or `../`) or from the repo root. The specifier of an import does not count. The reviewer can then fail a plan like 0055, and the lead that rewrites it adds the test to the task. Left alone: the ship fix, the checkpoint steps, the lead skill and the plan-reviewer skill file.

## Read first

A builder reads Goal, Read first, How it runs and its own task. Nothing else.

- The id of this plan is `0088-bug-plan-told-t1`.
- `src/planreview.ts`:
  - `readFiles`, lines 120–141: reads files into `{ shown, fresh, left }`, with a room of `FILES_MAX` characters per call.
  - `ownedFiles`, lines 143–148: the files the tasks own, each once, in the order of the task records. It reads none for a plan that breaks a rule of the plan check.
  - `filesSection`, lines 150–159: the `## Files` part of a prompt.
  - `reviewPlan`, lines 161–191, mainly lines 172–175, where the prompt of the reviewer is built.
- `test/readme.test.ts` line 5 is the real case: `readFileSync(new URL('../docs/commands.md', import.meta.url), 'utf8')`.
- `test/planreview.test.ts`: helpers `git` (line 32), `json` (42), `withRepo` (64–83), `reply` (85), `verdict` (92), `harness` (96–109), `optsOf` (111–116), `planWith` (368–386), `readWith` (388–402), `shownIn` (404–411) and `FILES_HEAD` (413). The tests `files shown` and `files new` (415–458) show the style. `readWith` writes the files without committing them.
- Work rules:
  - Cap every test run at 300 s.
  - Never start a real session. Never run `claude`, `npm`, `selfwind queue`, `selfwind start`, `selfwind run`, `selfwind plan`, `selfwind act` or `selfwind daemon`.
  - A new test name holds only letters, digits, spaces, commas, colons and hyphens.

Pinned lines:

Criteria of older plans pin the texts below. This plan replaces none of them. Each must still stand exactly once in its file, byte for byte. Add lines next to them, and never repeat one of them in a new line.

- `src/planreview.ts`:
  - `const shown = filesSection(owned, 'The files the tasks own, as they stand before the build.', 'Not there yet');` (0020)
  - `${skill}\n\n${planReviewBrief(text)}` (0016)
  - `parts.push(`### ${file}\n\n${fence(text)}`);` (0018)
  - `if (owned.left.length > 0) parts.push(` (0018)
  - `if (text.includes('\0') || text.length > room) { owned.left.push(file); continue; }` (0020)
  - `((e as { code?: string }).code === 'ENOENT' ? owned.fresh : owned.left).push(file);` (0018)
  - `if (!committed(o.root, planFile)) {`, `if (reasons.length === 0) {`, `if (await rewrite(o, planFile, text, reasons)) return 'rewritten';` and `const [model, effort] = modelsOf(o.config, 'reviewer')[0];` (0016, 0018, 0024)
  - Every other line that this plan does not name stays as it is.

## Tasks

```json
[
  {"id":"t1","checkpoint":"c1","title":"Show the plan reviewer the test files that read a file a task owns","owns":["src/planreview.ts","test/planreview.test.ts"],"waits":[],"why":"","rules":[{"rule":"The prompt of the plan reviewer ends with a section Tests that read these files that shows, in the order of their paths, each test file no task owns whose text names a file a task owns in a quoted path, from the folder of the test file or from the repo root.","test":"reader tests shown: a test file that names a file a task owns from its own folder or from the root is shown under Tests that read these files"},{"rule":"A test file that names an owned file only as the specifier of an import, a test file a task owns and a file outside a test folder are no readers, and with no reader the prompt has no section Tests that read these files.","test":"reader tests imports: an import, a test file a task owns and a file outside a test folder are no readers, and no reader means no section"}]}
]
```

### t1

Cause: `reviewPlan` shows the reviewer only the files the tasks own. A test that reads one of those files, and that no task owns, never reaches the reviewer. That is why plan 0055 could move a line that `test/readme.test.ts` checks.

Change `src/planreview.ts`:

- `filesSection(owned, what, gone, heading = 'Files')`: a fourth parameter with a default. The first part becomes `## ${heading}\n\n${what}`. Nothing else changes, and every caller of today keeps its output byte for byte.
- New `export function readerTests(root: string, owns: string[]): string[]`:
  - Candidates are the files that `git ls-files -z --cached --others --exclude-standard` lists in `root`, so files that are not committed count too. A candidate has a folder part, before the file name, that equals `test`, `tests` or `__tests__`, and is not in `owns`. Skip a file that cannot be read, that holds a NUL character or that is longer than 1,000,000 characters.
  - A quoted string is text between two equal quotes, `'`, `"` or `` ` ``, with no quote and no line break inside it.
  - Skip a string that is the specifier of an import, that is, when the text before its opening quote, without trailing spaces, ends with `from`, `import`, `import(` or `require(`.
  - Resolve a string that starts with `./` or `../` with `path.posix` against the folder of the test file. Take any other string as written.
  - The file is a reader when a resolved string equals a path in `owns`.
  - Return the readers in the order git lists them, which is the order of their paths, each once.
- In `reviewPlan`, after the pinned `const shown = …` line:
  - Compute the owned paths the way `ownedFiles` does: none for a plan that breaks the plan check.
  - Then `const readers = readFiles(o.root, readerTests(o.root, owns));` on one line of its own. The criterion `reproduce` changes that line.
  - When `readers.shown` or `readers.left` is not empty, the prompt is today's prompt followed by `\n` and `filesSection(readers, <what>, 'Not there', 'Tests that read these files')`. `<what>` is exactly: `Test files that no task owns and whose text names a file a task owns, as they stand before the build. A task that changes such a file keeps each of them green: it owns the test too, or its rules hold what the test checks.`
  - With no reader the prompt is exactly what it is today.
- The log line `plan review round 1: …` does not change.

Add two tests at the end of `test/planreview.test.ts`, with the exact names from `rules`. Use `withRepo`, `planWith` and `readWith`.

- `reader tests shown`:
  - The plan is `planWith([{ id: 't1', cp: 'c1', owns: ['docs/a.md'] }])`.
  - The files are:
    - `docs/a.md`
    - `test/a.test.js`, holding `const t = readFileSync(new URL('../docs/a.md', import.meta.url), 'utf8');`
    - `test/sub/b.test.js`, holding `const t = readFileSync(join(root, "docs/a.md"), 'utf8');`
    - `test/c.test.js`, holding `const t = 'docs/b.md';`
  - The prompt holds `\n\n## Tests that read these files\n\n` followed by the exact `<what>` line, after the Files section.
  - After that heading, the files shown are `test/a.test.js` and then `test/sub/b.test.js`, each with its exact text. `test/c.test.js` is not shown anywhere.
  - The Files section still shows only `docs/a.md`.
  - On today's main this test fails, because the prompt has no such section.
- `reader tests imports`:
  - The plan is `planWith([{ id: 't1', cp: 'c1', owns: ['src/m.js', 'test/own.test.js'] }])`.
  - The files are:
    - `src/m.js`
    - `test/imp.test.js`, holding `import { m } from '../src/m.js';` and, on a second line, `const n = await import('../src/m.js');`
    - `test/own.test.js`, holding `const t = readFileSync('src/m.js', 'utf8');`
    - `tools/x.js`, holding `const t = 'src/m.js';`
  - The prompt does not hold `Tests that read these files`.
  - The prompt ends with the Files section exactly as it does today.

Change no other test of the file.

## Checkpoints

```json
[
  {"id":"c1","title":"The plan reviewer sees the tests that read the files a plan changes","delivers":"Before a build, the plan reviewer's prompt shows each test file that no task owns and that names a file a task owns, under Tests that read these files, with the rule that a task changing such a file keeps those tests green. Imports do not count. A plan with no such test gets the same prompt as before. The loop still carries the demo plan from build to done.","use":["node","-e","const fs=require('fs'),os=require('os'),path=require('path'),cp=require('child_process');const bin=path.resolve('bin/selfwind.ts');const dir=fs.mkdtempSync(path.join(os.tmpdir(),'selfwind-use-c1-'));const env={...process.env,HOME:dir,USERPROFILE:dir};const r=cp.spawnSync(process.execPath,[bin,'demo','--adapter','fake'],{cwd:dir,env:env,encoding:'utf8',timeout:120000});fs.rmSync(dir,{recursive:true,force:true,maxRetries:10,retryDelay:200});const out=String(r.stdout).trim();if(r.status!==0||!out.includes('done 0001-add')){console.error('demo',r.status,out,r.stderr);process.exit(1);}console.log(out);"],"status":"done","commit":"222c3cb9454028d416c5c73e4a976aaad9b5fa08","evidence":"2026-12-05T22:08:05.893Z: 2 of 2 criteria proved. Tokens 767239, wall clock 335 s, human touches 0. Levels: t1 haiku/high, reviewer sonnet/medium."}
]
```

## How it runs

1. c1 has one task, t1. It changes `src/planreview.ts` and adds two tests at the end of `test/planreview.test.ts`.
2. The use command runs Selfwind through its real entry point, `bin/selfwind.ts demo --adapter fake`, in a temp folder with a home of its own. It expects exit code 0 and the line `done 0001-add`, removes the temp folder, and gives its child process a time limit. The plan review needs a real session, so the tests show the new section through `reviewPlan` with sessions that reply from a list.
3. No step needs the human.

Decisions:

- **No second ship fix.** The goal's first prevention, one fix task when the ship suite is red, is already on main through plan 0076. Its tests are `ship fix green` and `ship fix fails` in `test/start.test.ts`. Plan 0055 went red before 0076 shipped. This plan builds only the missing half.
- **The reviewer, not a new gate.** The plan review already reads the owned files before the build, and a lead rewrites a plan that fails it. Showing it the reader tests lets it fail a plan like 0055, and the rewrite then hands the test to the task. The ship fix stays the backstop when the review misses one.
- **What counts as a reader.** A quoted path in a test file that names the owned file, from the folder of the test file or from the root. An import specifier does not count, so a task that owns a source module does not flood the prompt with every test that imports it. A path built from parts, such as `join(root, 'docs', 'a.md')`, is not found. That is a known gap.
- **Its own room.** Reader tests are read with `readFiles`, so they get their own `FILES_MAX` room. A reader that does not fit is named under `Not shown here`, and the reviewer can open it with its read-only tools.

This plan names no manual action.

## The proof

```json
[
  {"id":"reproduce","task":"t1","claim":"A test file that reads a file a task owns, and that no task owns, is shown to the plan reviewer under Tests that read these files.","test":["node","--test","--test-name-pattern","reader tests shown","test/planreview.test.ts"],"mutation":{"file":"src/planreview.ts","intent":"Hand readFiles an empty list in place of the reader tests in reviewPlan, so no reader reaches the prompt.","find":"readFiles(o.root, readerTests(o.root, owns))","replace":"readFiles(o.root, [])"},"status":"passed","evidence":"2026-12-05T22:07:50.083Z test 664 ms, changed run exit 1"},
  {"id":"reader-imports","task":"t1","claim":"A test file that names an owned file only as the specifier of an import is no reader.","test":["node","--test","--test-name-pattern","reader tests imports","test/planreview.test.ts"],"mutation":{"file":"src/planreview.ts","intent":"Drop the check that skips the specifier of an import, so a test that only imports an owned file counts as a reader.","find":"if (IMPORTED.test(","replace":"if (false && IMPORTED.test("},"status":"passed","evidence":"2026-12-05T22:07:51.451Z test 703 ms, changed run exit 1"}
]
```

`find` and `replace` start empty. The builder picks the one line that carries out each intent, tries its pins with the pins command, and hands them in with its reply.

## Review and hand over

The reviewer gets the records and the diff, and answers:

- Does each test really test its claim, and does each pin match its intent and change behaviour?
- Does each pinned text under Read first still stand exactly once in `src/planreview.ts`?
- Does a plan with no reader test give the reviewer the same prompt, byte for byte, as before?
- Does `readerTests` resolve `./` and `../` paths from the folder of the test file, skip import specifiers, skip owned files and files outside a test folder, and list each reader once in path order?
- Did anything change outside the owned files, and does `npm test` pass?

The hand over says plainly:

- The plan reviewer now sees the tests that read a file a plan changes, and is told that a task changing such a file keeps those tests green.
- The ship-fix half of the goal was already on main through plan 0076. Plan 0055 stopped because it reached its ship before 0076 shipped.
- A path built from parts in a test is not found as a reader.
- What the use command printed.
