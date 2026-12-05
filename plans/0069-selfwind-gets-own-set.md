# Selfwind gets its own working principles, read only when they apply

## Goal

Today the rules on how an agent should work sit inside the role skills. Examples: the builder skill holds the least new code and never weaken a test, and the lead skill holds never ask what the code answers, find the cause first and plan the smallest change. So every brief carries all of them, needed or not. AGENTS.md cannot carry them, because a Selfwind session starts with no settings and never sees it. After this plan Selfwind holds a folder `principles/` with one short file per principle. Each file has a name, one when line that says when it applies, and a body in our own words. Every brief of every role carries an index right after its skill: one line per principle with its name and when line, and no body. An agent reads a body only when its when line fits, through an absolute path into the Selfwind install that every session may read. The rules on how to work move out of the builder and lead skills into principles, and each skill keeps only its own steps and its reply. The replies of the lead, the builders, the reviewers and the plan reviewer get a way to name each principle they applied and the change it made. Selfwind writes one ledger line per name, so a principle that is never applied can be removed later. The first set holds the nine principles below: what the skills held, plus the ideas the owner took from the masterclass of Lauren Tan as shown by Kem Glitch, in our own words. AGENTS.md credits them. The job steps of the role skills, the plan format and the proof stay as they are. It works when every brief holds the index and no principle body, no role skill still holds a rule that moved, a reply that names a principle writes one ledger line per name, the builder skill with the index is shorter than the builder skill was before, and `npm test` passes.

## Read first

- TypeScript that Node 24 runs directly: no build step, no dependencies, imports carry the `.ts` extension. Tests use `node:test` and `node:assert/strict`, live in `test/*.test.ts`, and remove each temp folder they make (`removeDir` in `test/fixtures/rm.ts`). `npm test` runs `node --test "test/*.test.ts"`.
- The skills are `skills/<role>/SKILL.md` for `lead`, `builder`, `reviewer`, `plan-reviewer` and `plan`. What a session gets is a skill body, then a brief:
  - `src/run.ts` `skillBody(role)` (lines 58-67) gives the body after the front matter. It is used for builder, reviewer and re-plan lead prompts in `src/run.ts`, for the planner lead in `src/cmd/start.ts` line 165, for the plan-fix lead in `src/planreview.ts` line 95, and for the ship-fix builder in `src/shipfix.ts` line 88.
  - `src/planreview.ts` line 167 builds the plan reviewer skill with `bodyOf(readFileSync(join(SELFWIND, 'skills', 'plan-reviewer', 'SKILL.md'), 'utf8'))`.
  - `src/intake.ts` `skillText()` (lines 152-154) gives the plan skill of a board intake. `boardOpening` and `goalsPrompt` use it.
  - `src/cmd/plan.ts` `opening(root, idea)` (lines 29-49) gives the plan skill and the session brief of `selfwind plan`. `bodyOf(text)` is there too.
- `src/adapters/claude-code.ts`: `toRulePath(dir)` (private, line 47), `settingsFor(role, seatDir, read)` (line 61), and `startSession`, which passes `settingsFor(opts.role, opts.seat.dir, opts.read)` at line 284. A read folder becomes a `Read(<rule path>/**)` allow rule. Builders get `Bash` first.
- `scripts/build.ts` line 13: `const COPIED = ['skills', 'README.md', 'LICENSE'];` is what the npm package copies besides the code. `scripts/wheel.py` wraps that whole package folder.
- `src/ledger.ts`: `Entry`, `SCHEMA`, `valid` (line 130), `append`, `read`. `src/verdict.ts`: `parseVerdict` (exactly the keys `reasons` and `verdict` today, line 38), the private `fencedBlocks`, and `builderReply`, which ignores fields it does not know.
- `src/align.ts` `readReply(reply, answered)` (line 246) reads a lead reply as a questions list or a plan from its first `# ` line on. `src/replan.ts` `acceptReplan(oldText, reply)` (line 42) reads a re-plan reply.
- Session ledger lines are written in `src/run.ts` `record` (lines 154-163), `src/planreview.ts` `attempt` (lines 76-89) and `src/cmd/start.ts` `align` (lines 183-192).
- `src/cmd/demo.ts` `fakeStart` (lines 104-118): the fake reviewer replies `json({ verdict: 'pass', reasons: [] })`.
- Commit `c6bd93e` is the main this plan starts from.

Pinned lines this plan replaces. The task that changes each line owns the older plan and adds its record to `## Replaced`:
- `scripts/build.ts`: `const COPIED = ['skills', 'README.md', 'LICENSE'];`. Criterion build-package-files of 0025-javascript-package (t1).
- `skills/builder/SKILL.md`: `Build what the task names and nothing else`. Criterion skill-builder-least of 0019-least-new-code (t3).
- `skills/lead/SKILL.md`: `Plan the smallest change that reaches the goal. Reuse what the repo already has, and add no task for something nobody asked for.` Criterion skill-lead-smallest of 0019-least-new-code (t3).
- `skills/lead/SKILL.md`: `Read the code first, and ask about it only when`. Criterion skill-lead-open-point of 0032-intake-before-the-planner-issue-68-an (t3).
- `skills/lead/SKILL.md`: `1. Find the cause first.`. Criterion lead-bug-cause of 0038-bug-plans-owner-decided-2026-12-03-a-bug (t3).

Pinned lines that stay. These must each still stand exactly once in their file, and no new line may repeat them:
- `skills/builder/SKILL.md`: the line that starts `- Do not try a pin by hand.` (0017); `"skipped": []}` (0019); `Selfwind asks the human one question about each action, and the human starts it.` (0027); `read that file with Read, and never copy it into your working directory.` (0050); ``Its name is exactly the record's `test`,`` (0066).
- `skills/lead/SKILL.md`: `name: lead`; `A new plan has at most 2 checkpoints`; the line ```` ```actions ````; `The first task of the first checkpoint adds a test`; `ask one question about it instead of a plan`; the Replaced, DESIGN.md, Image, Task-line and Checkpoint-line finds of 0031, 0043, 0050, 0066, 0067 and 0078.
- `skills/reviewer/SKILL.md`: `"verdict"` (0001), and the finds of 0019, 0020 and 0066. `skills/plan-reviewer/SKILL.md`: the finds of 0016, 0018, 0066 and 0067.
- `src/cmd/plan.ts`: `${bodyOf(skill)}`, `modelsOf(config, 'intake')[0]`, `- Start command: node ${bin}`.
- `src/run.ts`: the builder prompt line `const prompt = `${skillBody('builder')}...` (0017), the reviewer prompt line (0020), and every other find of older plans.
- `src/ledger.ts`: `&& kind !== 'released') return false;`, `&& kind !== 'flaky-goal'`, `checkpoint: 'str', reasons: 'str' }`. `src/verdict.ts`: `return { pass: false, reasons: [UNREADABLE] };` and the pin and action finds. `src/align.ts`: `if (answered) return` and the other finds. `src/adapters/claude-code.ts`: ``, ...read.map((d) => `Read(${toRulePath(d)}/**)`)];`` and `if (seatDir) dirs.unshift(toRulePath(seatDir));`.

## Tasks

```json
[
  {"id":"t1","checkpoint":"c1","title":"The principles folder with its loader and index, in the package and in the credits","owns":["principles/encode-lessons-in-structure.md","principles/fix-root-causes.md","principles/guard-the-context-window.md","principles/never-block-on-the-human.md","principles/never-weaken-a-test.md","principles/prove-it-works.md","principles/secrets-stay-with-the-human.md","principles/subtract-before-you-add.md","principles/test-behaviour-not-implementation.md","src/principles.ts","test/principles.test.ts","scripts/build.ts","test/build.test.ts","plans/0025-javascript-package.md","AGENTS.md"],"waits":[],"why":"","rules":[{"rule":"loadPrinciples gives each md file of the folder as its name, when line, absolute file path and body, sorted by name, and skips files of another kind.","test":"principles load: loadPrinciples gives each md file of the folder with its name, when line, file and body, sorted by name, and skips other files"},{"rule":"loadPrinciples throws an error that names the file for a file without front matter, without a name or a when line, with an empty body, or whose name is not its file name.","test":"principles refuse: a file without front matter, a name, a when line or a body, or whose name is not its file name, throws an error that names the file"},{"rule":"loadPrinciples reads a file with CRLF line breaks as the same file with LF line breaks, and gives its body trimmed.","test":"principles crlf: a file with CRLF line breaks reads as one with LF line breaks, and its body is trimmed"},{"rule":"principlesIndex gives the heading, the read line with the folder in forward slashes, and one line per principle with its name and when line, joined with one line break each and none at the end, and no line of any body.","test":"principles index: the index is the heading, the read line with the folder, and one line per principle with its name and when line, joined with line breaks and none at the end, and no body"},{"rule":"The folder principles holds exactly the nine principles of the first set.","test":"principles set: the folder holds exactly the nine principles of the first set"},{"rule":"Each when line of the folder is at most 80 characters and each body is at most 25 lines.","test":"principles short: each when line is at most 80 characters and each body at most 25 lines"},{"rule":"The package holds each file of bin and src as .js, the skills, the principles, the README, the license and a package.json, and nothing else.","test":"package files: the package holds each file of bin and src as .js, the skills, the principles, the README, the license and a package.json, and nothing else"}]},
  {"id":"t2","checkpoint":"c1","title":"Every brief carries the index after its skill, and every session may read the folder","owns":["src/run.ts","src/planreview.ts","src/intake.ts","src/cmd/plan.ts","src/adapters/claude-code.ts","test/principles-brief.test.ts","test/planreview.test.ts","test/adapter.test.ts","test/plan-cmd.test.ts"],"waits":["t1","t3"],"why":"It imports src/principles.ts of t1, and its test that the builder skill got shorter needs the slimmed builder skill of t3.","rules":[{"rule":"skillBody of lead, builder and reviewer is the skill body, an empty line and principlesIndex().","test":"principles brief: skillBody of lead, builder and reviewer is the skill body, an empty line and the principles index"},{"rule":"No skill text of any role holds a body line of a principle.","test":"principles brief body: no skill text of any role holds the body of a principle"},{"rule":"The opening of a plan session is the plan skill body, an empty line, the index, an empty line and the session brief.","test":"principles brief plan: the opening of a plan session holds the index between the plan skill and the session brief"},{"rule":"The board opening and the goals prompt of an intake hold the index right after the plan skill body.","test":"principles brief intake: the board opening and the goals prompt of an intake hold the index after the plan skill"},{"rule":"The prompt of the plan reviewer is its skill body, an empty line, the index, an empty line and the plan review brief.","test":"principles plan review: the prompt of the plan reviewer holds the index after its skill"},{"rule":"startSession gives every session a Read allow rule for the principles folder, after the rules of its read folders.","test":"principles read: every session gets a Read allow rule for the principles folder, after the rules of its read folders"},{"rule":"The builder skill with the index is shorter than the body of the builder skill at commit c6bd93e.","test":"principles shorter: the builder skill with the index is shorter than the builder skill of commit c6bd93e"}]},
  {"id":"t3","checkpoint":"c1","title":"The rules that moved leave the builder and lead skills","owns":["skills/builder/SKILL.md","skills/lead/SKILL.md","test/builder-skill.test.ts","test/lead-limits.test.ts","test/principles-moved.test.ts","plans/0019-least-new-code.md","plans/0032-intake-before-the-planner-issue-68-an.md","plans/0038-bug-plans-owner-decided-2026-12-03-a-bug.md"],"waits":[],"why":"","rules":[{"rule":"No role skill holds a sentence of a rule that moved to a principle.","test":"principles moved: no role skill holds a rule that moved to a principle"},{"rule":"The builder skill is the text of the list SKILL in its test, line for line.","test":"builder skill: the file is this text, line for line"},{"rule":"The Image rule of the builder skill stands in the section Rules, before the section Pins.","test":"board image builder skill: the rules of the builder skill say to read an Image line and never copy the file"},{"rule":"Step 4 of the lead skill says only that an open point of the goal is for the lead to settle.","test":"lead open point: the lead skill says that an open point of the goal is for the lead to settle"},{"rule":"The section A bug goal of the lead skill holds its intro and two numbered steps: the reproducing test in the first task, and one question when the bug does not show in a test.","test":"lead bug goal: the lead skill says that a bug goal is planned with a reproducing test in the first task, or asked about"}]},
  {"id":"t4","checkpoint":"c2","title":"Replies name the principles applied, Selfwind reads them, and the ledger takes a principle line","owns":["src/principles.ts","src/ledger.ts","src/verdict.ts","src/align.ts","src/replan.ts","skills/builder/SKILL.md","skills/lead/SKILL.md","skills/reviewer/SKILL.md","skills/plan-reviewer/SKILL.md","test/principles-reply.test.ts","test/builder-skill.test.ts","test/reviewer-skill.test.ts","test/plan-reviewer-skill.test.ts"],"waits":[],"why":"","rules":[{"rule":"principlesOf reads the list of a principles block at the end of a reply.","test":"principles reply block: principlesOf reads the list of a principles block at the end of a reply"},{"rule":"Without such a block, principlesOf reads the principles list of the last fenced json record of a reply, or of the whole reply when it is one record.","test":"principles reply record: principlesOf reads the principles list of a json record reply, fenced or bare"},{"rule":"principlesOf keeps only records whose name is a known principle, the first record of each name, and a change of one non-empty line cut to 300 characters.","test":"principles reply filter: principlesOf keeps only known names, the first record of a name and a change of one non-empty line cut to 300 characters"},{"rule":"principlesOf gives an empty list for a reply that names no principles or does not parse, and never throws.","test":"principles reply none: a reply without principles, or one that does not parse, gives an empty list"},{"rule":"withoutPrinciples takes a principles block at the end of a text off and leaves a text without one as it is.","test":"principles strip: withoutPrinciples takes a principles block at the end off and leaves any other text as it is"},{"rule":"A principles line with another fence line between it and the last fence line of a text is no principles block: withoutPrinciples leaves that text as it is and principlesOf gives an empty list for it.","test":"principles fence between: a principles line with another fence line between it and the last fence is no block"},{"rule":"readReply reads a questions list or a plan that ends with a principles block as if the block were not there.","test":"principles lead reply: readReply reads a questions list or a plan that ends with a principles block as if the block were not there"},{"rule":"acceptReplan accepts a plan that ends with a principles block, and the accepted text holds no block.","test":"principles replan: acceptReplan accepts a plan that ends with a principles block, and the accepted text holds no block"},{"rule":"parseVerdict reads a record with the keys principles, a list, reasons and verdict as its verdict, and any other extra key stays unreadable.","test":"verdict principles: a verdict record with a principles list reads as its verdict, and another extra field stays unreadable"},{"rule":"A ledger line of kind principle with at, plan, role, name and change is valid, and one without change is not.","test":"principles ledger: a principle line with at, plan, role, name and change is valid, and one without change is not"},{"rule":"appendPrinciples writes one principle line per principle a reply names, with the given at, plan and role, and none for a reply that names none.","test":"principles append: appendPrinciples writes one ledger line per principle a reply names, with the given at, plan and role"},{"rule":"The builder, reviewer, plan-reviewer and lead skills each hold their line on naming the principles applied exactly once.","test":"principles skills: the builder, reviewer, plan-reviewer and lead skills each say once how to name the principles applied"},{"rule":"The builder skill is the text of the list SKILL in its test, line for line.","test":"builder skill: the file is this text, line for line"},{"rule":"The reviewer skill is the text of the list SKILL in its test, line for line.","test":"reviewer skill: the file is this text, line for line"},{"rule":"The plan reviewer skill is the text of the list SKILL in its test, line for line.","test":"plan reviewer skill: the file is this text, line for line"}]},
  {"id":"t5","checkpoint":"c2","title":"Every session of a lead, a builder or a reviewer writes the principles its reply names to the ledger","owns":["src/run.ts","src/planreview.ts","src/cmd/start.ts","src/cmd/demo.ts","test/run.test.ts","test/planreview.test.ts","test/start.test.ts","test/demo.test.ts"],"waits":["t4"],"why":"It calls appendPrinciples of t4, and a reviewer verdict that names principles reads only once parseVerdict of t4 takes the field.","rules":[{"rule":"In a run, the reply of a builder and the verdict of a reviewer that name principles each write one principle line per name, with the plan id and the role builder or reviewer.","test":"principles run: the reply of a builder and the verdict of a reviewer that name principles each write one principle line per name under their role"},{"rule":"A re-plan reply that ends with a principles block writes one principle line per name with the role lead.","test":"principles run lead: a re-plan whose reply ends with a principles block writes one principle line per name under the role lead"},{"rule":"A session that is not ok writes no principle line, whatever its text holds.","test":"principles not ok: a session that is not ok writes no principle line"},{"rule":"The plan reviewer and the lead that rewrites a plan each write the principles their reply names, with the role plan-reviewer or lead.","test":"principles review ledger: the plan reviewer and the lead that rewrites the plan each write the principles their reply names under their role"},{"rule":"The lead that plans a goal writes the principles its reply names with the role planner, and the committed plan file holds no principles block.","test":"principles planner: the lead that plans a goal writes the principles its reply names under the role planner, and the committed plan holds no principles block"},{"rule":"The fake reviewer of the demo names the principle prove-it-works, so the ledger of a kept demo holds one principle line for it.","test":"demo principle: the fake reviewer of the demo names prove-it-works, and the kept ledger holds one principle line for it"}]}
]
```

### t1

**`principles/<name>.md`**: nine new files, one per principle. Each file is these lines, then a line break at the end:

```
---
name: <name>
when: <when line>
---
# <Title>

<body: short sentences in plain English, our own words, no text copied from any source>
```

The name, the when line and the title of each, exactly:

| name | when | title |
|---|---|---|
| encode-lessons-in-structure | when a mistake or a lesson shows up for the second time. | Encode lessons in structure |
| fix-root-causes | when you fix a bug, a failing test or a reason a review gave. | Fix root causes |
| guard-the-context-window | when you are about to read a file, a search result or a long output. | Guard the context window |
| never-block-on-the-human | when you are about to ask the human something or wait for them. | Never block on the human |
| never-weaken-a-test | when a test fails and changing the test looks easier than the code. | Never weaken a test |
| prove-it-works | when you are about to say that something is done or works. | Prove it works |
| secrets-stay-with-the-human | when a step needs a secret, a key, a token or a login. | Secrets stay with the human |
| subtract-before-you-add | when you are about to add code, a file, a task, an option or a layer. | Subtract before you add |
| test-behaviour-not-implementation | when you write, plan or review a test. | Test behaviour, not implementation |

What each body says. The rules leave the role skills in t3, so every point below must be there:
- encode-lessons-in-structure: a lesson kept only in prose fades. When a mistake comes back, put it where the structure catches it next time: a test, a check, a type, a principle or a line of a skill.
- fix-root-causes: find the cause before you fix. Read the evidence and the code it leads to until you can name the line that goes wrong and why. Fix it once, where it starts, not where it shows. Look at every caller of what you change.
- guard-the-context-window: read only what the work needs. Search before you read a whole file, and read what the brief already shows there rather than again. When you need several files, ask for them in one step. Keep long output out: filter it or take its tail.
- never-block-on-the-human: on work that can be undone, decide with the best default and say what you chose. Ask only what only the human can decide. Read the code first, and never ask what the code answers. Give each question your recommendation.
- never-weaken-a-test: a failing test is information. No skip, no loosened or deleted assertion, no special case for the test in the code. Change the code, or say why the test is wrong.
- prove-it-works: run what you built and read the result before you call it done. Finish every part that was named. Say what you skipped or did not check; never hide it.
- secrets-stay-with-the-human: never do a login yourself and never ask for a key; that is a step for the human. Then the actions guidance, all of it, in our own words: a step runs in the human's own shell, where an agent's credentials can be set too. A step that reads a secret from a password manager uses the human's own login: it clears the agent's variable for that one command (for 1Password `OP_SERVICE_ACCOUNT_TOKEN`) and names the human's account. A `run` step is no shell, so a pipe or a variable needs a shell named in the command (`powershell -NoProfile -Command` on Windows, `bash -c` elsewhere). A secret already in a password manager goes from there straight into the command that needs it through that pipe, never through `ask`, an argument or a file. The step stops before it writes anything when it read nothing. `ask` is for what no manager holds, such as a one-time code.
- subtract-before-you-add: before you add, see what you can take away or reuse. Look for the helper the repo already has. Build or plan what was named and nothing else: no option, layer, abstraction or task nobody asked for. Plan the smallest change that reaches the goal. Where a brief gives code in full, copy it as it stands. Never cut validation, a security check or the handling that prevents data loss to save code.
- test-behaviour-not-implementation: a test checks what a caller or a user sees, not the steps inside. It fails when the behaviour breaks and keeps passing through a refactor. One rule per test, and the test name says the rule.

**`src/principles.ts`**, new:

```ts
export const PRINCIPLES_DIR: string; // resolve(dirname(fileURLToPath(import.meta.url)), '..', 'principles')
export interface Principle { name: string; when: string; file: string; body: string }
export function loadPrinciples(dir: string = PRINCIPLES_DIR): Principle[];
export function principlesIndex(dir: string = PRINCIPLES_DIR): string;
```

- `loadPrinciples` reads each file of `dir` whose name ends in `.md` (`\r\n` read as `\n`), sorted by name. It skips every other entry.
  - The front matter is the lines between a first line `---` and the next line `---`, each `key: value`. `name` and `when` are needed.
  - `body` is the text after the closing `---`, trimmed. `file` is `join(dir, file name)`.
  - It throws `Error(\`principle <file name>: <what is wrong>\`)` for: no front matter, no name, no when line, an empty body, or a name that is not the file name without `.md`.
- `principlesIndex` gives these lines joined with `\n`, with no line break at the end:
  1. `## Principles`
  2. an empty line
  3. ``Read `<dir>/<name>.md` only when its line fits what you do.``, where `<dir>` is `dir` with each `\` turned into `/`, and `<name>` stands as written
  4. an empty line
  5. then one line `- <name>: <when>` per principle, in the order of `loadPrinciples`.

**`test/principles.test.ts`**, new: the six `principles ...` tests of the rules.
- The load, refuse, crlf and index tests write their files into a temp folder.
- The refuse test has one case each: a file without front matter (its first line is no `---`), without a name, without a when line, with an empty body, and with a name that is not its file name. Each error message names the file.
- The crlf test writes one file with `\r\n` line breaks and blank lines around its body. Its name, when line and body equal those of the same file written with `\n`, and the body has no white space at its start or its end.
- The index test compares the whole index with one expected string, built from lines joined with `\n`. That string does not end in a line break, and the test checks that no body line of the temp files stands in it.
- The set and short tests read the real folder through `loadPrinciples()`. The names of the set test, in order: encode-lessons-in-structure, fix-root-causes, guard-the-context-window, never-block-on-the-human, never-weaken-a-test, prove-it-works, secrets-stay-with-the-human, subtract-before-you-add, test-behaviour-not-implementation.

**`scripts/build.ts`**: the COPIED line becomes `const COPIED = ['skills', 'principles', 'README.md', 'LICENSE'];`. In the comment on line 1, add the principles after the skills.

**`test/build.test.ts`**:
- The test `package files: ...` gets the name of the rule. It adds the files of `principles/` to the list it wants, beside the skills, and compares their text with the repo's, as it does for the skills.
- In `other files: ...`, the small repo also gets `'principles/a.md': '# A\n'`. Its expected list becomes `['LICENSE', 'README.md', 'bin/tool.js', 'package.json', 'principles/a.md', 'skills/a/SKILL.md', 'src/deep/n.js']`. Nothing else in that file changes.

**`plans/0025-javascript-package.md`**: it has no `## Replaced` yet. At its end, after an empty line, add `## Replaced`, an empty line, and this line, and end the file with one line break:

`- build-package-files, replaced by 0069-selfwind-gets-own-set: The package holds each file of bin and src as .js, the skills, the principles, the README, the license and a package.json, and nothing else.`

**`AGENTS.md`**: add one bullet at the end of `## Credits`, and change nothing else:

``- The working principles in [`principles/`](principles/): never block on the human on reversible work, subtract before you add, fix root causes, prove it works, test behaviour not implementation, guard the context window and encode lessons in structure are ideas from a masterclass by Lauren Tan as shown by Kem Glitch (`kem_glitch` on Instagram), written here in our own words; no text of it is copied.``

### t2

The index goes right after the skill body in every prompt that carries a role skill. The skill body with the index comes first, then the brief, as today.

- **`src/run.ts`**: `skillBody(role)` returns `` `${<the body as today>}\n\n${principlesIndex()}` ``. Import `principlesIndex` from `./principles.ts`. No other line changes. The builder and reviewer prompt lines are pinned and stay as they are. `src/cmd/start.ts`, `src/shipfix.ts` and the plan-fix lead in `src/planreview.ts` get the index through `skillBody`.
- **`src/planreview.ts`**: the plan reviewer skill line becomes `` const skill = `${bodyOf(readFileSync(join(SELFWIND, 'skills', 'plan-reviewer', 'SKILL.md'), 'utf8'))}\n\n${principlesIndex()}`; ``.
- **`src/intake.ts`**: `skillText()` returns the plan skill body, `\n\n`, and `principlesIndex()`.
- **`src/cmd/plan.ts`**: `opening` returns `` `${bodyOf(skill)}\n\n${principlesIndex()}\n\n${brief.join('\n')}\n` ``. `${bodyOf(skill)}` stays once.
- **`src/adapters/claude-code.ts`**:
  - `toRulePath` becomes `export function toRulePath`.
  - In `startSession`, the settings argument becomes `settingsFor(opts.role, opts.seat.dir, [...(opts.read ?? []), PRINCIPLES_DIR])`.
  - `settingsFor` itself does not change.
  - A session started by `claude-code-open.ts` (the terminal plan session) is interactive, and the human approves the read there. That file does not change.
- **`test/principles-brief.test.ts`**, new:
  - `principles brief: ...`: for `lead`, `builder` and `reviewer`, `skillBody(role)` equals the role's SKILL.md after its front matter, trimmed, plus `\n\n` plus `principlesIndex()`.
  - `principles brief body: ...`: for each principle of `loadPrinciples()`, take its first body line after the title that is not empty. That line stands in none of these: `skillBody` of the three roles, `opening(tempRoot, 'an idea')`, `boardOpening('/repo/x', 'an idea')`.
  - `principles brief plan: ...`: `opening(root, idea)` holds `` `${bodyOf(planSkill)}\n\n${principlesIndex()}\n\n# Session brief\n` ``.
  - `principles brief intake: ...`: `boardOpening` and `goalsPrompt('/repo/x', 'Add a thing', 'Goal: a', null)` each hold `` `${bodyOf(planSkill)}\n\n${principlesIndex()}\n\n` ``.
  - `principles shorter: ...`: `skillBody('builder').length` is less than the constant `BUILDER_SKILL_BEFORE`. Measure that number once while you build: run `git show c6bd93e:skills/builder/SKILL.md` and take its length the way `skillBody` reads a body without the index (`\r\n` as `\n`, the text after the second `---` line, trimmed). Write it as a number literal with a comment that names the commit.
- **`test/planreview.test.ts`**: one new test, `principles plan review: ...`. Use `withRepo`, `harness([verdict(true, [])])` and `optsOf`. The prompt of the one call starts with `# Plan reviewer\n` and holds `` `\n\n${principlesIndex()}\n\n# Plan review brief\n` ``.
- **`test/adapter.test.ts`**:
  - New test `principles read: ...`. A reviewer `startSession` without `read` passes allow `[<principles rule>]`. A builder with `read: [folder]` passes `['Bash', <folder rule>, <principles rule>]`. The principles rule is `` `Read(${toRulePath(PRINCIPLES_DIR)}/**)` ``.
  - The existing tests `builder rules: ...` and `board image session read: a session given a read folder passes its rule in --settings` now expect the principles rule last in their allow lists. Nothing else in them changes.
- **`test/plan-cmd.test.ts`**: in `intake entry: ...`, the marker becomes `` `${skill}\n\n${principlesIndex()}\n\n${head}` ``. Nothing else in that file changes.

### t3

The rules on how to work leave the skills. What the skills say stays the same in every other line.

- **`skills/builder/SKILL.md`**: delete these lines and nothing else:
  - In `## Rules`, the line `- Never weaken a test: no skip, no loosened or deleted assertion, no special case for the test in the code.`
  - The whole section `## The least new code`: its heading, the empty line after it, its six bullets, and the empty line after them. `## Pins` then follows the Rules list after one empty line.
  - The last paragraph, which starts `A step runs in the human's own shell`, and the empty line before it. The file then ends with the line that starts ``A step is `run` (`command`, a list)``, and one line break.
- **`test/builder-skill.test.ts`**:
  - The list `SKILL` loses exactly the same entries.
  - In `board image builder skill: ...`, the section that ends the Rules is `## Pins`, not `## The least new code`.
  - Both test names stay.
- **`skills/lead/SKILL.md`**:
  - Step 4 of `## Start` becomes `4. An open point that the goal names is yours to settle.`
  - In `## A bug goal`, delete the line that starts `1. Find the cause first.` Then `2. The first task...` becomes `1. The first task...`, and `3. When you cannot...` becomes `2. When you cannot...`. Their words do not change.
  - In `## Plan rules`, delete the line `Plan the smallest change that reaches the goal. Reuse what the repo already has, and add no task for something nobody asked for.`
  - In the paragraph that starts ``A step is `run` (a command as a list)``, cut everything from ` A step runs in the human's own shell` to the end of the line. The line then ends with ``No plan holds a secret: an `ask` step asks for it when the action runs.``
  - The file goes from 80 to 78 lines.
- **`test/lead-limits.test.ts`**:
  - Delete the test `lead smallest change: ...`. Its rule moved to subtract-before-you-add.
  - `lead open point: ...` gets the name of the rule. It asserts that the new step 4 line stands exactly once in `## Start`, and that the line before it starts with `3. Ask a question only when`.
  - `lead bug goal: ...` gets the name of the rule. It asserts the heading, the intro and the two renumbered steps, each exactly once and in order, as it does today with three. The next heading is `## Reply with questions`, the line before it is empty, and the line before that is the second step.
  - Every other test there stays as it is. `lead replaced` still passes, because its anchor `Plan the smallest change` is gone and the check `at > smallest` holds with -1.
- **`test/principles-moved.test.ts`**, new: `principles moved: ...`. It reads `skills/<role>/SKILL.md` of `lead`, `builder`, `reviewer`, `plan-reviewer` and `plan`, and asserts that none holds any of these strings:
  - `Never weaken a test`, `The least new code`, `Reuse what the repo already has`, `Build what the task names and nothing else`
  - `Fix a cause once`, `Finish every part the task names`, `Never cut validation`, `gives its code in full`
  - `Find the cause first`, `Never ask what the code answers`, `Read the code first`, `Plan the smallest change`
  - `password manager`, `the human's own shell`
- **Replaced records**, each section the last of its file and ending with one line break.
  - `plans/0019-least-new-code.md`: its `## Replaced` holds its records in the order of its proof list, so it becomes these four lines in this order. The first and last stand there today.
    - `- reply-bare-list, replaced by 0027-manual-actions-a-plan-can-name-steps: ...` (as it stands)
    - `- skill-builder-least, replaced by 0069-selfwind-gets-own-set: The rules about the least new code stand in the principle subtract-before-you-add, not in the builder skill, as principles-moved holds.`
    - `- skill-lead-smallest, replaced by 0069-selfwind-gets-own-set: Planning the smallest change stands in the principle subtract-before-you-add, not in the lead skill, as principles-moved holds.`
    - `- skill-plan-smallest, replaced by 0032-intake-before-the-planner-issue-68-an: ...` (as it stands)
  - `plans/0032-intake-before-the-planner-issue-68-an.md` has no `## Replaced` yet. Add it at the end, after an empty line, with an empty line and `- skill-lead-open-point, replaced by 0069-selfwind-gets-own-set: Step 4 of the lead skill says only that an open point of the goal is for the lead to settle, and never asking what the code answers stands in the principle never-block-on-the-human, as lead-open-point-settle holds.`
  - `plans/0038-bug-plans-owner-decided-2026-12-03-a-bug.md`: the same, with `- lead-bug-cause, replaced by 0069-selfwind-gets-own-set: Finding the cause first stands in the principle fix-root-causes, not in the lead skill, as principles-moved holds.`

### t4

**`src/principles.ts`**, three more exports:

```ts
export interface Applied { name: string; change: string }
export function principlesOf(text: string, names: string[] = loadPrinciples().map((p) => p.name)): Applied[];
export function withoutPrinciples(text: string): string;
export function appendPrinciples(file: string, text: string, base: { at: number; plan: string; role: string }): void;
```

- A **principles block at the end** works like this:
  - Read `\r\n` as `\n` and drop trailing white space.
  - The last line is ```` ``` ````, and the nearest line above it that opens a fence is ```` ```principles ````. Trailing spaces are allowed on both, and no other fence line stands between them.
- `withoutPrinciples` gives the text before that opening line, with its trailing white space removed, when the text ends with such a block. Otherwise it gives the text as it is.
- `principlesOf` never throws, and gives `[]` when nothing below applies:
  1. When the text ends with a principles block, its inner lines parsed as JSON, when that is a list, are the items.
  2. Otherwise, take the fenced blocks of the text from the last one back (export `fencedBlocks` from `src/verdict.ts` and reuse it). The first block that parses to a JSON object with a list `principles` gives the items. Failing that, the whole trimmed text, when it parses to such an object.
  3. An item is kept when:
     - it is an object with a string `name` in `names`, not seen before;
     - its string `change`, trimmed, is not empty and holds no line break. Cut the change to 300 characters.
     - At most `names.length` items are kept.
- `appendPrinciples` calls `append(file, { kind: 'principle', at, plan, role, name, change })` once per item of `principlesOf(text)`, in order.

**`src/ledger.ts`**:
- Add `export interface PrincipleUsed { kind: 'principle'; at: number; plan: string; role: string; name: string; change: string }` to `Entry`.
- Add `principle: { at: 'num', plan: 'str', role: 'str', name: 'str', change: 'str' }` to `SCHEMA`.
- In `valid`, insert ` && kind !== 'principle'` directly before `&& kind !== 'released') return false;`, so both pinned finds stay.

**`src/verdict.ts`**:
- `parseVerdict` takes the sorted keys `['reasons', 'verdict']` as today, or `['principles', 'reasons', 'verdict']` when `principles` is a list. Any other set of keys stays unreadable. The verdict it gives is still `{ pass, reasons }`.
- `fencedBlocks` gets `export`.

**`src/align.ts`**: in `readReply`, the text is `withoutPrinciples(reply.replace(/\r\n/g, '\n')).trim()`.

**`src/replan.ts`**: in `acceptReplan`, the lines are `withoutPrinciples(reply.replace(/\r\n/g, '\n')).split('\n')`.

**The skills** each get one line, after an empty line, and nothing else changes:
- `skills/builder/SKILL.md`, as the new last line of the file:
  ``\`principles\` is a field you add when a principle of the index changed your work: one record per principle, with its \`name\` and the \`change\` it made, in one line.``
- `skills/reviewer/SKILL.md` and `skills/plan-reviewer/SKILL.md`, directly after the line that starts ``\`verdict\` is``:
  ``Add a field \`principles\` when a principle of the index changed your verdict: one record per principle, with its \`name\` and the \`change\` it made, in one line.``
- `skills/lead/SKILL.md`, directly after the paragraph that starts ``A step is \`run\` (a command as a list)`` and before the empty line and `## Images`:
  ``After the list or the plan, end the reply with one fenced block with the info word \`principles\` when a principle of the index changed it: one record per principle, with its \`name\` and the \`change\` it made, in one line. Selfwind takes that block off before it reads the reply.``
  This makes the file 80 lines, the most that `skill shape` in `test/skills.test.ts` allows.
- In this section the backslashes before backticks are only markdown escapes: the skill lines hold plain backticks.

**`test/builder-skill.test.ts`, `test/reviewer-skill.test.ts`, `test/plan-reviewer-skill.test.ts`**: each list `SKILL` gets the same two entries at the same place. The test names stay.

**`test/principles-reply.test.ts`**, new: the other tests of the rules. Use real names from the folder, such as `fix-root-causes` and `prove-it-works`. `principles ledger: ...` goes through `append` and `read` on a temp ledger file. `principles append: ...` reads its temp ledger back with `read`.
- `principles fence between: ...` uses a text that ends with these lines: a line ```` ```principles ````, a line ```` ``` ````, a line holding `[{"name":"fix-root-causes","change":"Fixed it where it starts."}]`, and a last line ```` ``` ````. `withoutPrinciples` gives that text exactly as it is, and `principlesOf` gives `[]`.

The builder skill with the index must stay shorter than it was at c6bd93e (test `principles shorter: ...` of t2). The line above keeps it so.

### t5

Each change is one new line right after an existing session ledger line. No existing line changes except the import lines.

- **`src/run.ts`**: in `record`, directly after the `append(ledger, { kind: 'session', ... })` call, add `if (r.ok) appendPrinciples(ledger, r.text, { at, plan: planId, role });`. Builder, reviewer and re-plan lead sessions all pass through `record`.
- **`src/planreview.ts`**: in `attempt`, directly after its session `append`, add `if (r.ok) appendPrinciples(o.ledger, r.text, { at, plan: o.planId, role: as });`.
- **`src/cmd/start.ts`**: in `align`, directly after its session `append`, add `if (r.ok) appendPrinciples(ledger, r.text, { at, plan: planId, role: 'planner' });`.
- **`src/cmd/demo.ts`**: the fake reviewer replies `json({ verdict: 'pass', reasons: [], principles: [{ name: 'prove-it-works', change: 'Checked that the test of add-sum fails when add subtracts.' }] })`.
- **Tests**: use the helpers of each file, following these existing tests.
  - `test/run.test.ts`, after the test `a re-plan that the lead gives is accepted, and the checkpoint starts again from it`: `principles run: ...`, `principles run lead: ...` and `principles not ok: ...`. In them, a builder reply record and a reviewer verdict carry a `principles` list. A lead reply is a plan followed by a principles block. A builder session that is not ok has text holding a principles record and writes none.
  - `test/planreview.test.ts`, after `review fail recorded: ...` and `plan rewrite: ...`: `principles review ledger: ...`.
  - `test/start.test.ts`, after `a goal is carried from the lead to a shipped change`: `principles planner: ...`. It also reads the committed `plans/<id>.md` and asserts that it holds no ```` ```principles ````.
  - `test/demo.test.ts`, after `demo --keep leaves a repo ...`: `demo principle: ...`. It reads `<kept>/.selfwind/ledger.jsonl` and finds exactly one line with kind `principle`, role `reviewer` and name `prove-it-works`.
  - Each new test asserts the role, the name, the change and the plan of the principle lines.

## Checkpoints

```json
[
  {"id":"c1","title":"Selfwind holds its principles, every brief carries their index, and the rules that moved leave the skills","delivers":"principles/ holds nine principles with a name, a when line and a body. Every prompt of a lead, builder, reviewer, plan reviewer or plan session carries the index after its skill, one line per principle and no body. Every session may read the folder through its absolute path. The builder and lead skills no longer hold the rules that moved, and the builder skill with the index is shorter than before. The npm package carries the folder.","use":["node","-e","const fs=require('fs'),os=require('os'),path=require('path'),cp=require('child_process');const bin=path.resolve('bin/selfwind.ts');const dir=fs.mkdtempSync(path.join(os.tmpdir(),'selfwind-principles-'));const env={...process.env,HOME:dir,USERPROFILE:dir};const r=cp.spawnSync(process.execPath,[bin,'plan','--print','an idea'],{cwd:dir,env:env,encoding:'utf8',timeout:60000});fs.rmSync(dir,{recursive:true,force:true});const out=r.stdout||'';if(r.status!==0||!out.includes('\\n## Principles\\n')||!out.includes('\\n- fix-root-causes: when ')||out.includes('# Fix root causes')){console.error(r.status,out.slice(-3000),r.stderr);process.exit(1);}console.log('the plan session brief holds the principles index and no body');"],"status":"done","commit":"20606c1bf3e0df426db3434c8f46ffcb8364f378","evidence":"2026-12-05T05:38:21.510Z: 6 of 6 criteria proved. Tokens 3332706, wall clock 1641 s, human touches 0. Levels: t1 haiku/low, t2 haiku/low, t3 sonnet/medium, reviewer sonnet/high."},
  {"id":"c2","title":"Replies name the principles they applied, and the ledger records each one","delivers":"A builder or reviewer reply record and a plan reviewer verdict may carry a principles field. A lead reply may end with a principles block, which Selfwind takes off before it reads the plan or the questions. Each named principle becomes one principle line in .selfwind/ledger.jsonl with the plan, the role, the name and the change.","use":["node","-e","const fs=require('fs'),os=require('os'),path=require('path'),cp=require('child_process');const bin=path.resolve('bin/selfwind.ts');const home=fs.mkdtempSync(path.join(os.tmpdir(),'selfwind-applied-'));const env={...process.env,HOME:home,USERPROFILE:home};const r=cp.spawnSync(process.execPath,[bin,'demo','--adapter','fake','--keep'],{cwd:home,env:env,encoding:'utf8',timeout:120000});const out=r.stdout||'';const m=/^kept (.+)$/m.exec(out);let hit=[];if(m){const dir=m[1].trim();const f=path.join(dir,'.selfwind','ledger.jsonl');if(fs.existsSync(f))hit=fs.readFileSync(f,'utf8').split('\\n').filter((l)=>l.trim()!=='').map((l)=>JSON.parse(l)).filter((e)=>e.kind==='principle'&&e.role==='reviewer'&&e.name==='prove-it-works');fs.rmSync(dir,{recursive:true,force:true,maxRetries:5,retryDelay:200});}fs.rmSync(home,{recursive:true,force:true});if(r.status!==0||!out.includes('done 0001-add')||hit.length!==1){console.error(r.status,out,r.stderr);process.exit(1);}console.log('principle line: '+hit[0].change);"],"status":"done","commit":"836dae03e26dffd4545f02f63a6f6cf687ff6406","evidence":"2026-12-05T06:06:57.069Z: 5 of 5 criteria proved. Tokens 2898982, wall clock 1714 s, human touches 0. Levels: t4 haiku/low, t5 haiku/high, reviewer sonnet/medium."}
]
```

## How it runs

There are two checkpoints.
- **c1**: t1 and t3 run side by side. t2 waits for both: it imports `src/principles.ts`, and its length test needs the slimmed builder skill.
- **c2**: t4 first, then t5, which calls `appendPrinciples`. A verdict that names principles only reads once `parseVerdict` takes the field.

Decisions this plan settles:
- **How a session reads a body** (the open point): through an absolute path into the Selfwind install. The adapter already grants extra read folders by an allow rule (the attachments), so `startSession` gives every session one more rule, for `principles/`. Copying the folder into each session would put untracked files in the builder scratch and in the repo where lead and reviewer sessions work. The terminal plan session is interactive, and its human approves the read.
- **Where the index goes**: right after the skill body. That is the one place every role's prompt shares, and the brief keeps its place after it.
- **What moved**: from the builder skill, never weaken a test, the section on the least new code, and the paragraph on secrets in a password manager. From the lead skill, never ask what the code answers (with read the code first), find the cause first, plan the smallest change, and the same paragraph on secrets. The steps, the replies and the format of actions stay in the skills. The reviewer, plan reviewer and plan skills held no rule on how to work, so they only get the index, and the reply field in c2.
- **The reply field**: builder and reviewer replies are one JSON record, so `principles` is a field of that record. A lead reply is a plan file or a questions list, which has no record, so it ends with a fenced `principles` block. Selfwind takes that block off before it reads the reply, and the plan format does not change.
- **The ledger line**: `{"kind": "principle", "at", "plan", "role", "name", "change"}`, one per name, with the `at` and role of its session line. The role is `planner` for the lead that plans a goal, as its session line has it today.

Left out on purpose:
- The ship-fix builder: its brief asks for one short paragraph, not the builder record, so it has no field to name a principle in. It still gets the index through `skillBody`.
- The plan session (intake) gets the index but no reply field. The goal names the lead, the builders and the reviewers.
- A command that counts principle lines or removes unused principles. The ledger holds what such a command needs; it is a later goal.
- Copying the folder into a session folder, and any change to the plan format or the proof.

## The proof

```json
[
  {"id":"principles-index","task":"t1","claim":"The index holds one line per principle with its name and when line, and no body.","test":["node","--test","--test-name-pattern","principles index:","test/principles.test.ts"],"mutation":{"file":"src/principles.ts","intent":"Write the body of each principle in its index line in place of its when line.","find":"for (const p of loadPrinciples(dir)) lines.push(`- ${p.name}: ${p.when}`);","replace":"for (const p of loadPrinciples(dir)) lines.push(`- ${p.name}: ${p.body}`);"},"status":"passed","evidence":"2026-12-05T05:36:57.309Z test 123 ms, changed run exit 1"},
  {"id":"principles-package","task":"t1","claim":"The npm package holds the principles folder.","test":["node","--test","--test-name-pattern","package files:","test/build.test.ts"],"mutation":{"file":"scripts/build.ts","intent":"Take 'principles' out of the list COPIED.","find":"const COPIED = ['skills', 'principles', 'README.md', 'LICENSE'];","replace":"const COPIED = ['skills', 'README.md', 'LICENSE'];"},"status":"passed","evidence":"2026-12-05T05:36:57.854Z test 280 ms, changed run exit 1"},
  {"id":"index-skill-body","task":"t2","claim":"skillBody of each role ends with the principles index.","test":["node","--test","--test-name-pattern","principles brief: skillBody","test/principles-brief.test.ts"],"mutation":{"file":"src/run.ts","intent":"Return the skill body without the index from skillBody.","find":"return `${lines.slice(i + 1).join('\\n').trim()}\\n\\n${principlesIndex()}`;","replace":"return lines.slice(i + 1).join('\\n').trim();"},"status":"passed","evidence":"2026-12-05T05:36:58.232Z test 193 ms, changed run exit 1"},
  {"id":"index-read-rule","task":"t2","claim":"Every session may read the principles folder.","test":["node","--test","--test-name-pattern","principles read:","test/adapter.test.ts"],"mutation":{"file":"src/adapters/claude-code.ts","intent":"Pass opts.read alone to settingsFor in startSession, so the principles folder gets no Read rule.","find":"[...(opts.read ?? []), PRINCIPLES_DIR]","replace":"(opts.read ?? [])"},"status":"passed","evidence":"2026-12-05T05:36:58.683Z test 256 ms, changed run exit 1"},
  {"id":"principles-moved","task":"t3","claim":"No role skill holds a rule that moved to a principle.","test":["node","--test","--test-name-pattern","principles moved:","test/principles-moved.test.ts"],"mutation":{"file":"skills/builder/SKILL.md","intent":"Add the sentence Never weaken a test. at the end of the first line of the section Rules.","find":"Anything else is dropped when the work is promoted.","replace":"Anything else is dropped when the work is promoted. Never weaken a test."},"status":"passed","evidence":"2026-12-05T05:36:58.907Z test 112 ms, changed run exit 1"},
  {"id":"lead-open-point-settle","task":"t3","claim":"Step 4 of the lead skill only says that an open point is for the lead to settle.","test":["node","--test","--test-name-pattern","lead open point:","test/lead-limits.test.ts"],"mutation":{"file":"skills/lead/SKILL.md","intent":"Add Never ask what the code answers. back at the end of step 4.","find":"4. An open point that the goal names is yours to settle.","replace":"4. An open point that the goal names is yours to settle. Never ask what the code answers."},"status":"passed","evidence":"2026-12-05T05:36:59.135Z test 111 ms, changed run exit 1"},
  {"id":"applied-block","task":"t4","claim":"The principles block at the end of a reply is read.","test":["node","--test","--test-name-pattern","principles reply block:","test/principles-reply.test.ts"],"mutation":{"file":"src/principles.ts","intent":"Look for a block with the info word json instead of principles at the end of a reply.","find":"'```principles'","replace":"'```json'"},"status":"passed","evidence":"2026-12-05T06:06:19.464Z test 225 ms, changed run exit 1"},
  {"id":"verdict-principles","task":"t4","claim":"A verdict with a principles list reads as its verdict.","test":["node","--test","--test-name-pattern","verdict principles:","test/principles-reply.test.ts"],"mutation":{"file":"src/verdict.ts","intent":"Accept only the two keys reasons and verdict again.","find":"if (!plain && !withPrinciples) return unreadable();","replace":"if (!plain) return unreadable();"},"status":"passed","evidence":"2026-12-05T06:06:19.777Z test 158 ms, changed run exit 1"},
  {"id":"lead-reply-strip","task":"t4","claim":"A lead reply that ends with a principles block reads as its questions or its plan.","test":["node","--test","--test-name-pattern","principles lead reply:","test/principles-reply.test.ts"],"mutation":{"file":"src/align.ts","intent":"Read the reply in readReply without taking the principles block off.","find":"const text = withoutPrinciples(reply.replace(/\\r\\n/g, '\\n')).trim();","replace":"const text = reply.replace(/\\r\\n/g, '\\n').trim();"},"status":"passed","evidence":"2026-12-05T06:06:20.128Z test 158 ms, changed run exit 1"},
  {"id":"run-ledger","task":"t5","claim":"A builder reply and a reviewer verdict that name principles write their principle lines.","test":["node","--test","--test-name-pattern","principles run:","test/run.test.ts"],"mutation":{"file":"src/run.ts","intent":"Remove the appendPrinciples call from record.","find":"if (r.ok) appendPrinciples(ledger, r.text, { at, plan: planId, role });","replace":"void at;"},"status":"passed","evidence":"2026-12-05T06:06:23.756Z test 1813 ms, changed run exit 1"},
  {"id":"demo-principle","task":"t5","claim":"The demo reviewer names a principle and the ledger holds its line.","test":["node","--test","--test-name-pattern","demo principle:","test/demo.test.ts"],"mutation":{"file":"src/cmd/demo.ts","intent":"Leave the principles field out of the verdict of the fake reviewer.","find":", principles: [{ name: 'prove-it-works', change: 'Checked that the test of add-sum fails when add subtracts.' }]","replace":", principles: []"},"status":"passed","evidence":"2026-12-05T06:06:27.897Z test 2115 ms, changed run exit 1"}
]
```

## Review and hand over

The reviewer of each checkpoint checks:
- Each file changed only where its task section says.
- Every pinned line that stays still stands exactly once in its file.
- The five Replaced records stand in their plans, in the form and the order that `plans record` in `test/plans-record.test.ts` holds.
- The principle bodies are in our own words, with no text copied from any source.
- Every point listed for a body in t1 is there, so nothing that left a skill is lost.
- No prompt holds a principle body.
- No test starts a real session or leaves a folder behind.

The driver runs each checkpoint's use command, then `npm test`.

The hand-over tells the owner:
- Selfwind now holds nine principles in `principles/`. Every brief carries a short index of them, and a session opens a body only when its when line fits.
- The builder and lead skills hold only their steps and their replies. The builder skill with the index is shorter than it was at c6bd93e.
- Each principle a lead, builder, reviewer or plan reviewer applies becomes one `principle` line in `.selfwind/ledger.jsonl`.
- After some plans, the ledger shows which principles are never applied, as candidates to remove.
- AGENTS.md credits the masterclass ideas.
