# Plan 0051: intake direction at a glance

## Goal

Today the intake session replies with its direction as markdown under six heads. The New goal panel of the board shows that reply raw in a `pre`, so the owner sees `**`, `-` and backticks in a long wall of text. The owner decided on 2026-12-03, after the prototype `intake-direction-proto.html`, to change this:

- The intake returns its direction as one JSON object with fixed block types: title, labels, idea, summary, beforeAfter, in, out, doneWhen, openPoints and evidence. Only title and summary are required.
- A zero-dependency validator checks the object. When the reply fails the check, the session runs once more.
- The board draws each block with its own HTML and CSS in the Night shift style, with no external library, as the prototype does.
- The owner can click the option pills of an open point. The picked options go with Yes, start it to the goals session as the owner's choices. An open point left unpicked stays for the planner.
- The intake writes in English, whatever language the idea is in.
- `selfwind plan` in the terminal shows the direction as readable plain text, made from the same JSON by a new `selfwind plan --show <file>`.
- An intake record written before this change, with a markdown direction, still shows as plain text.
- The Board artboard gets the direction view in the same commit as the board code.

A chart block, for example tokens per plan, is left for later, so the validator refuses a `chart` key. This plan keeps one block that the owner's list does not name: an optional `parts` block. Today's Parts head is how the intake splits an idea that is too big into several goals, and dropping it would lose that.

## Read first

A builder reads Goal, Read first, How it runs and its own task. Nothing else.

- The id of this plan is `0051-intake-direction-at-a-glance-today-the`.
- Plan 0050 (paste images on the board) may ship before this plan is built. It changes `src/intake.ts`, `src/board.ts` and their tests. Whatever it added stands: keep it and build on top of it.

**Code rules for every task**

- TypeScript that Node 24 runs directly. No build step, no dependencies, nothing to install.
- Tests use `node:test` and `node:assert/strict`.
  - A test that builds fixtures builds them in a fresh directory under `os.tmpdir()` and removes it.
  - A test file imports nothing from another test file.
- Each test of a criterion has a name that starts with the pattern of the criterion's `test` command. No other test name in that file contains that pattern.
- No secret-shaped literal anywhere, tests included. Everything is in English.

**Work rules for every task**

- Cap every test run at 300 s. Run your own test files in full before you reply; the driver runs the whole suite.
- Never start a real session. Never run `claude`, `npm`, `selfwind queue`, `selfwind start`, `selfwind run`, `selfwind act` or `selfwind daemon`. Never run `selfwind plan` without `--show` or `--print`.
- Never run `selfwind prove` on a plan file under `plans/` of your working directory. Try your pins with the pins command.
- A test that exists does not change, except where a task says so. New tests go at the end of their file.

**Pinned lines.** Criteria of earlier plans pin texts in files this plan owns, and `plans record` in `test/plans-record.test.ts` checks that each one still stands in its file. Every pinned text that stands today stays, exactly once. A pin is a substring, so its indentation may change. No older plan gets a Replaced line. The ones next to the change:

- `skills/plan/SKILL.md`:
  - `## 1. Intent`
  - `Then stop and wait. Go on only after the human says yes.`
  - `- **Open points**: what you do not know.`
  - `## 3. Start`
  - `What you do not know is an open point for the planner, never a question and never a guess.`
  - `and go on to step 2 without waiting for a yes.`
  - ``A bug goal is one goal. It starts with `Bug: `,``
  - ``- **Ledger**: the lines of `.selfwind/ledger.jsonl` about the plan or the time the report names, when there are any.``
  - ``end its goal with the sentence `Priority: high.` The queue``
- `src/cmd/plan.ts`:
  - `const ideaLines = ['## Idea', '', idea, ''];`
  - `if (opts.print) { out(text); return 0; }`
  - `modelsOf(config, 'intake')[0]`
  - `- Start command: node ${bin`
  - `${bodyOf(skill)`
  - `const bin = BIN;`
- `src/intake.ts`:
  - `'## On the board', '', ...BOARD_FIRST]`
  - `body = lines.slice(i + 1, end)`
  - `return readRaw(home).filter(isIntake);`
  - `deps.seats ?? seatsOf(home)`
  - `role: 'lead', seat: { name: seat.name, dir: seat.dir`
  - `for (const goal of got.goals) {`
  - `const owner = answer === null ? 'Yes.' :`
  - ``{ state: 'waiting', error: `the goals session ended``
  - `if (readIntakes(home).every((x) => x.id !== rec.id)) {`
  - `signal?.addEventListener('abort', done, { once: true`
  - `if (!r.limited) return r;`
  - `else if (x.state === 'writing') list[i] = { ...x, state: 'waiting',`
  - `const listed = readRepos(home).find((r) => sameRepo(r.path, f.repo));`
  - `role: 'intake', seat: seat.name`
  - `else if (next.state === 'started') d.log(`
  - `let picked = pickModel(d.seats, read(ledger), d.now(), config.window_ms, models, 0);`
- `src/board.ts`:
  - `pre.textContent = plain(rec.direction);`
  - `setTimeout(intakes, 5000)`
  - `<label class="hint" for="intake-idea">`
  - `box.appendChild(el('p', 'intake-idea', plain(rec.idea)));`
  - `#plan-body { display: flex; flex-direction: column; gap: 12px; }`
  - and every other pinned text that stands today.

**What exists**, read on 2026-12-03 with main at 0dee296:

- `src/intake.ts` holds the board intake.
  - `Intake` is `{ id, repo, idea, state, direction: string | null, answer: string | null, plans, error, at }`. `isIntake` drops a record of another shape.
  - `boardOpening(root, idea)` is the skill body, then `briefOf`, then `## On the board` with the lines of `BOARD_FIRST`. Those lines ask for the six heads.
  - `direction()` runs one session with `runSession`. It stores the trimmed reply as `direction` in a `waiting` record. A session that is not ok, or an empty reply, leaves a `failed` record.
  - `goalsPrompt(root, idea, direction, answer)` fences the direction, then gives the owner's answer, then `BOARD_GOALS`. `goalsOf` reads the last fenced `json` block of a reply.
  - `boardIntake(home, 'yes', body)` checks the body with `strings(body, ['id'], ['correction'])`, which refuses an unknown key or a value that is not a string. It sets `state: 'writing'` and runs `goals()` in the background.
- `src/cmd/plan.ts` has these parts:
  - `opening(root, idea)` is the skill body, then `# Session brief`, `## Idea`, `## This repo`, `- Root:` and `- Start command: node <bin> start "<goal>"`.
  - `main(args)` takes one idea and an optional `--print`; anything else is usage, exit 2.
  - `USAGE` is `usage: selfwind plan "<idea>" [--print]`.
- `skills/plan/SKILL.md` is the intake skill. It is at most 80 lines, and `test/plan-skill.test.ts` holds its whole text in `AGREED`. Its step 1 lists the six heads, and line 9 reads `Write to the human in their language. A goal is in English.`
- `docs/commands.md` is pinned whole by `DOC` in `test/commands-doc.test.ts`. `test/readme.test.ts` checks that its plan line starts with ``- `selfwind plan "<idea>" [--print]` ``.
- `src/board.ts` `SCRIPT` builds the intake records with `el()`, `button()` and `textContent` only:
  - `recordOf(rec)` adds the repo chip `span.chip.chip-0` and `p.intake-idea`.
  - For `waiting` it adds `pre.direction` with the direction text, the error line `p.refused`, a hidden `div.correct` (textarea, Send, Cancel), then the buttons Yes, start it (`follow`), Correct it (`reply`) and Cancel (`reply`).
  - `button()` sets `type` with `setAttribute('type', 'button')`.
  - `drawIntakes` redraws the list after each 5 s `/intake/list`. While a correction is open it keeps the list in `heldIntakes` instead.
  - `boardRig()` in `test/board.test.ts` runs `SCRIPT` with fake elements. They have `createElement`, `appendChild`, `kids`, `textContent`, `setAttribute`/`getAttribute`, `hidden`, `listeners` and a global `JSON`; there is no `createTextNode`. The test `board intake text` checks that every node's `innerHTML` stays `''`.
  - The CSS colors are `--ground #1D1A3A`, `--card #2C2856`, `--text #FFF8EE`, `--muted #CFC8E8`, `--coral #FF8A65`, `--sky #7FD8FF`, `--yellow #FFD166` and `--green #7BE495`.
  - The only URL in the page today is the Google Fonts `<link rel="stylesheet" href="https://fonts.googleapis.com/css2?...">`.
- `design/project/Board.dc.html` shows the Intake now panel at lines 79–101. A waiting intake has the repo chip, the stage, `{{ cur.idea }}`, `{{ cur.text }}` in a `pre-line` span, and the buttons Yes, start it, Correct it and No. The bug branch (`curIsBug`) says `The evidence shows a fault, so no yes is needed.` with a `Skip ahead` button.

**The direction shape.** This is the text of `DIRECTION_SHAPE` in `src/direction.ts`, one array item per line:

```
The direction is one JSON object. Only title and summary are required; leave out a block you have nothing for. No other key is allowed.
- "title": the idea in at most 8 words.
- "labels": {"bug": true or false, "plans": the number of plans it becomes, 1 to 9}.
- "idea": the owner's own words, as they wrote them, at most 300 characters.
- "summary": what changes and why, in at most two sentences.
- "beforeAfter": {"before": picture, "after": picture}, the screen or the flow now and after. A picture is {"label": text, "lanes": 1 to 4 of {"name": text, "cards": 0 to 6 of {"text": at most 40 characters, "state": "idle", "run" or "wrong", "progress": {"done": n, "total": m}, which is optional}}}.
- "in": what the change covers, 1 to 8 lines.
- "out": what it leaves alone, each with its reason, 1 to 8 lines.
- "doneWhen": what the owner runs or sees when it is done, 1 to 8 lines.
- "openPoints": what you do not know, 1 to 6 of {"question": text, "options": 2 to 4 short answers, "recommended": the index from 0 of the option you advise}.
- "evidence": code refs such as src/status.ts:80 and commits such as commit 1a5defb, 1 to 12, each at most 80 characters.
- "parts": only for an idea too big for one plan: the goals it becomes, 2 to 9 lines, in build order.
Every text is one line, in English except idea, with code names in backticks.
```

**Limits the validator holds.**

- Every string is non-empty after trimming, has no `\r` or `\n`, and is at most 300 characters.
- The title has at most 8 words (split on white space) and at most 80 characters.
- The summary has at most 2 matches of `/[.!?](?=\s|$)/g` and at most 400 characters.
- A card text is at most 40 characters. `progress.done` is an integer from 0 to `total`, and `total` is an integer from 1 to 9.
- An option is at most 60 characters, and an evidence item at most 80.
- `labels` has exactly the keys `bug` (a boolean) and `plans` (an integer from 1 to 9).
- Every object has only its own keys. A wrong key is refused as `unknown key: <path>`, for example `unknown key: chart` or `unknown key: beforeAfter.before.lanes[0].color`.
- Each error names its path, for example `beforeAfter.after.lanes[1].cards[0].state must be idle, run or wrong`.

**The example.** These are the values of the prototype, with its idea put into English. `test/fixtures/direction.json` holds this object, and tests and the artboard use it:

```
{"title":"Only the plan being built stands in Building","labels":{"bug":true,"plans":1},"idea":"after answering a question a plan goes straight back to building even when one is already there","summary":"After an answer, a parked plan jumps to Building, even when the builder is busy with another plan. The queue itself still builds one at a time; only the lane is wrong.","beforeAfter":{"before":{"label":"Now: 3 answers, 4 in Building","lanes":[{"name":"READY","cards":[]},{"name":"BUILDING","cards":[{"text":"#44 building","state":"run"},{"text":"#40 waiting","state":"wrong"},{"text":"#39 waiting","state":"wrong"},{"text":"#38 waiting","state":"wrong"}]}]},"after":{"label":"After: 1 in Building, 3 in Ready","lanes":[{"name":"READY","cards":[{"text":"#40","state":"idle","progress":{"done":2,"total":3}},{"text":"#39","state":"idle","progress":{"done":1,"total":2}},{"text":"#38","state":"idle","progress":{"done":1,"total":3}}]},{"name":"BUILDING","cards":[{"text":"#44 building","state":"run"}]}]}},"in":["The lane follows the builder: Building means the builder line names this plan (`src/board.ts:91`)","A waiting card with a branch shows its checkpoint progress","Test: 3 plans with a branch, builder on 1, gives 1 Building and 2 Ready"],"out":["Queue order and one at a time: already right","`answer` and `boardAnswer`: they only write and wake","Which resumed plan the queue picks: bugs first, unchanged"],"doneWhen":["You answer 3 parked plans while 1 builds","Exactly 1 card stays in Building, the 3 others in Ready","When the builder finishes, the next card moves to Building"],"openPoints":[{"question":"Should `selfwind status` make the same split, or only the board?","options":["Board only","Both"],"recommended":0},{"question":"How does a Ready card show it is half built?","options":["Progress bar","A label resumes"],"recommended":0}],"evidence":["src/status.ts:80","src/board.ts:91","src/cmd/queue.ts:109","commit 1a5defb"]}
```

**Look values from the prototype.** The prototype is not in the work trees; these are its values, in the `DESIGN.md` tokens.

- Panel: as `.intake` today, with a gap of 18px between blocks when it holds a direction view.
- Labels row: a flex row with a gap of 8px that wraps. Chips use the `.chip` rule. The repo chip is `chip-0` (yellow), the bug chip `chip-bug` (coral), and the plans chip has a sky background.
- State pill `waiting for your yes`: IBM Plex Mono 11px, yellow text, 2px solid yellow border, 999px radius, padding 1px 9px, `margin-left: auto`.
- Title: Rubik 800, 22px, margin 0.
- Idea quote: 13px, dim, italic, 4px solid dim left border, padding-left 10px.
- Summary: 16px, line-height 1.5, max-width 760px, paper.
- Section head: IBM Plex Mono 11px, letter-spacing 0.08em, dim, upper case. Section: a column with a gap of 10px.
- Before and after:
  - The grid is `1fr 40px 1fr` with a gap of 12px, `align-items: center`.
  - A box has a night background, a 2px border and a 10px radius, padding 12px, and is a column with a gap of 8px. The before box is coral (border and label); the after box is mint.
  - The label is 12px 600.
  - The lanes are a grid of equal columns with a gap of 8px. A lane is a column with a gap of 5px, and its name is IBM Plex Mono 10px, dim.
  - A mini card is IBM Plex Mono 11px, with a 2px paper border, a 6px radius, padding 4px 6px and a card background. A `run` card is sky (border and text) and a `wrong` card coral.
  - The arrow `→` is 26px yellow and centered.
- In and Out:
  - The two columns are `1fr 1fr` with a gap of 14px.
  - The table is 13px with collapsed borders. A cell has padding 7px 8px, a 1px `#4a4580` bottom border and line-height 1.4. The first cell is 22px wide and 800.
  - The In mark `✓` is mint; the Out mark `–` is dim.
- Inline code: IBM Plex Mono 12px, night background, padding 1px 5px, 4px radius, sky.
- Done when: night background, 2px mint border, 10px radius, padding 12px 14px, a column with a gap of 6px, 13px. Each line has `☐ ` before it, in mint.
- Open point card: night background, 2px yellow border, 10px radius, padding 12px 14px, a column with a gap of 8px. The question is 14px 600.
  - The pills are a wrapping row with a gap of 6px.
  - A pill is a button: 12px, 2px dim border, 999px radius, padding 3px 10px, dim, transparent.
  - The recommended pill has a yellow border and yellow text, and its text starts with `★ `.
  - A picked pill has a yellow background and night text.
- Evidence: a wrapping row of inline code chips with a gap of 6px.
- Buttons row: a wrapping flex row with a gap of 10px.
  - Yes, start it is the existing `follow` button.
  - Correct it is the existing `reply` button.
  - Cancel is a small link: transparent, no border, dim, underline, 600.
- Under 640px the before and after grid and the In and Out columns are one column, and the arrow turns 90 degrees.

## Tasks

```json
[
  {"id":"t1","checkpoint":"c1","title":"src/direction.ts: the direction shape, its zero-dependency check, the reply reader, the plain text and the owner's picks, with the example fixture","owns":["src/direction.ts","test/direction.test.ts","test/fixtures/direction.json"],"waits":[],"why":""},
  {"id":"t2","checkpoint":"c1","title":"The board intake asks for the JSON direction, checks it with one retry, and takes the owner's picks with the yes","owns":["src/intake.ts","test/intake.test.ts","test/limit-sites.test.ts"],"waits":["t1"],"why":"It imports DIRECTION_SHAPE, directionOf, choicesOf and the Choice type from src/direction.ts, and its tests read test/fixtures/direction.json; t1 writes both."},
  {"id":"t3","checkpoint":"c1","title":"The plan skill asks for the JSON direction in English, and selfwind plan --show prints it as plain text in the terminal","owns":["skills/plan/SKILL.md","test/plan-skill.test.ts","src/cmd/plan.ts","test/plan-cmd.test.ts","docs/commands.md","test/commands-doc.test.ts"],"waits":["t1"],"why":"It imports DIRECTION_SHAPE, directionOf and directionText from src/direction.ts, and its tests read test/fixtures/direction.json; t1 writes both."},
  {"id":"t4","checkpoint":"c2","title":"The board draws the direction at a glance, with clickable option pills that go with the yes","owns":["src/board.ts","test/board.test.ts","design/project/Board.dc.html"],"waits":[],"why":""}
]
```

### t1

A new module with no imports outside `node:` and no I/O.

```ts
export type CardState = 'idle' | 'run' | 'wrong';
export interface MiniCard { text: string; state: CardState; progress?: { done: number; total: number } }
export interface Lane { name: string; cards: MiniCard[] }
export interface Picture { label: string; lanes: Lane[] }
export interface OpenPoint { question: string; options: string[]; recommended: number }
export interface Direction {
  title: string; summary: string;
  labels?: { bug: boolean; plans: number }; idea?: string;
  beforeAfter?: { before: Picture; after: Picture };
  in?: string[]; out?: string[]; doneWhen?: string[];
  openPoints?: OpenPoint[]; evidence?: string[]; parts?: string[];
}
export interface Choice { question: string; option: string }
export const DIRECTION_SHAPE: readonly string[];
export function checkDirection(value: unknown): string[];
export function directionOf(text: string): { direction: Direction } | { error: string };
export function directionText(d: Direction): string;
export function choicesOf(d: Direction, picks: unknown): { choices: Choice[] } | { error: string };
```

- `DIRECTION_SHAPE` holds the lines of the shape in Read first, word for word.
- `test/fixtures/direction.json` holds the example of Read first, as one JSON object.
- `checkDirection` gives every error, as described under limits in Read first. It gives an empty list for a valid direction.
  - A missing required key gives `<path> is missing`, for example `title is missing` or `labels.plans is missing`.
  - The errors come in the order of the keys in `DIRECTION_SHAPE` (title, labels, idea, summary, beforeAfter, in, out, doneWhen, openPoints, evidence, parts), and the unknown keys after them. So `{}` gives `title is missing`, then `summary is missing`.
- `directionOf` reads a reply.
  - For an empty or blank text it gives `the reply is empty`.
  - When the reply has fenced blocks that open with a line that is exactly ```` ```json ````, it takes the last such block. Otherwise it takes the whole trimmed text. A block that is not closed gives `the json block is not closed`.
  - Text that does not parse gives `the json does not parse`.
  - Otherwise it gives the errors of `checkDirection` joined by `; `, or the parsed object as the direction.
- `directionText` gives the plain text below, with no line break at the end.
  - Every backtick is removed from every text.
  - A block that is left out is left out whole, with its empty line.
  - Blocks are parted by one empty line. The head (title, labels, idea, summary) is one group without empty lines.
  - The before and after labels print as they are given. The example's labels already carry their own `Now:` and `After:` words, so no prefix is added.

  ```
  <title>
  bug, 1 plan                            (labels: "bug, " only when bug; "plan" for 1, else "plans")
  Your idea: "<idea>"
  <summary>

  <before.label>
    <lane name>: <card>, <card>          (a lane without cards: "<lane name>: none")
  <after.label>
    <lane name>: <card>

  In:
    + <item>
  Out:
    - <item>
  Done when:
    [ ] <item>
  Open points (the planner decides, unless you pick):
    1. <question>
       * <recommended option> (recommended)
       - <other option>
  Evidence: <item>, <item>
  Parts:
    1. <part>
  ```

  A card is `<text>`, then ` <done>/<total>` when it has progress, then ` (running)` for `run` or ` (wrong)` for `wrong`.
- `choicesOf` checks picks against a direction.
  - `picks` must be a list, else `choices must be a list`.
  - Each pick must be an object with exactly the keys `point` and `option`, both integers, else `choice <n> must be {point, option}` (n counts from 1).
  - `point` must index `openPoints`, else `choice <n>: no open point <point>`.
  - `option` must index that point's options, else `choice <n>: open point <point> has no option <option>`.
  - Two picks of one point give `choice <n>: open point <point> is picked twice`.
  - The result is `{ question, option }` with the texts, sorted by point.
- Tests, in the new `test/direction.test.ts`. They read the example from `test/fixtures/direction.json`.
  - `direction blocks: ...`.
    - `DIRECTION_SHAPE` equals, line for line, the shape of Read first, which the test holds as its own literal list.
    - The example passes and comes back equal. `{title, summary}` alone passes.
    - Without a title or a summary it gives `title is missing` and `summary is missing`.
    - `chart` at the top, and an extra key in a lane, are refused as unknown keys.
  - `direction limits: ...`. Each of these, put into the example, is refused with an error that holds its path:
    - a title of 9 words, and a title of 81 characters in 8 words;
    - a summary of three sentences, and a summary of 401 characters in one sentence;
    - a blank `in` item, an `in` item of 301 characters, and an item with a line break;
    - `in` with 0 and with 9 items, `openPoints` with 7 points, `evidence` with 13 items, and `parts` with 1 and with 10 items;
    - a picture with 0 and with 5 lanes, and a lane with 7 cards;
    - a card text of 41 characters, and a card state `done`;
    - progress `{done: 4, total: 3}`, `{done: 0, total: 0}`, `{done: 0, total: 10}` and `{done: 1.5, total: 3}`;
    - an open point with 1 or 5 options, an option of 61 characters, and `recommended` equal to the number of options;
    - an evidence item of 81 characters;
    - `labels.plans` of 0, `labels.bug` of `"yes"`, `labels` without `plans` (`labels.plans is missing`), and `labels` with an extra key (`unknown key: labels.x`).
  - `direction reply: ...`.
    - The JSON of the example in a fenced block after some text reads. Two blocks give the last one. A bare JSON reply reads.
    - A markdown reply gives `the json does not parse`, and a blank one `the reply is empty`.
    - A reply whose ```` ```json ```` block has no closing fence gives `the json block is not closed`.
    - `{}` in a fenced block gives exactly `title is missing; summary is missing`.
  - `direction text: ...`.
    - The example gives the exact expected text, with `Now: 3 answers, 4 in Building` and `After: 1 in Building, 3 in Ready` as the label lines. It holds no backtick and no `**`.
    - A direction of only title and summary gives two lines.
    - The labels line is `3 plans` for `{bug: false, plans: 3}` and `bug, 2 plans` for `{bug: true, plans: 2}`.
    - A direction of title, summary and `parts: ['a', 'b']` ends with the lines `Parts:`, `  1. a` and `  2. b`, after one empty line.
  - `direction choices: ...`.
    - Picks on points 1 and 0 come back sorted with their texts.
    - An option past the last of its point, a point twice, an unknown point, an extra key and a list that is not a list are each refused with their message.
    - `{point: 0.5, option: 0}` and `{point: '0', option: 0}` each give `choice 1 must be {point, option}`.

### t2

`src/intake.ts`:

- Change `BOARD_FIRST`, keeping its pinned use in `boardOpening`. Its lines say:
  - There is no start command and no command is run, as today, and no file is written.
  - Do step 1 only.
  - Write the direction in English, whatever language the idea is in.
  - Reply with the direction as one fenced block with the info word json, and nothing else.
  - Then comes `## Direction shape` with the lines of `DIRECTION_SHAPE`.
  - The lines about the owner's answer stay.
- `Intake` gets an optional `choices?: Choice[]`. `isIntake` accepts a record without the field, and one with a list of `{question: string, option: string}`. An old record keeps reading.
- `direction()`:
  - Run the session. A session that is not ok fails the record as today.
  - Read the reply with `directionOf`. When it passes, store `JSON.stringify(direction)` as `direction` in a waiting record.
  - When it does not pass, run one more session with the prompt `boardOpening(root, idea)` followed by `\n## Your last reply\n\nIt did not pass the check: <error>\n\nReply again with the whole direction in one fenced block with the info word json, and nothing else.\n`.
  - When the second reply fails too, or that session is not ok, fail the record. Its error is `the direction does not pass the check: <error>`, or the session line of today.
  - Never a third session. An empty reply counts as one that fails the check, so `the intake session gave no direction` is no longer written.
- The `yes` action:
  - Take `choices` out of the body before `strings(rest, ['id'], ['correction'])` checks the rest, so that an unknown key is still refused.
  - Missing choices, or an empty list, means no picks. When there are picks, read the stored direction with `directionOf`. When it is not a direction (an old markdown record) or has no open points, refuse with `the direction has no open points`. Otherwise refuse with the error of `choicesOf`.
  - A refusal writes nothing and starts no session.
  - Store `choices` (`[]` when none) with `state: 'writing'` and `answer`.
- `goalsPrompt(root, idea, direction, answer, choices: Choice[] = [])`. When `choices` is not empty, add `## The owner's choices` after the owner's answer, with one line `- <question> Picked: <option>` each.
- `BOARD_GOALS` gets one line: ``Put each of the owner's choices into its goal as `Owner choice: <the question> <the option>.`, and each open point the owner did not pick as `Open point for the planner: <the point>.` ``. `goals()` passes `rec.choices ?? []`.

`test/limit-sites.test.ts`:

- The test `limit intake model` scripts `reply('Goal: a')`, which now fails the check. Its reply becomes the example of `test/fixtures/direction.json` in a fenced json block. Its other asserts stay, and an assert on `direction` follows the stored JSON. No other test in this file changes.

`test/intake.test.ts`. Tests read the example from `test/fixtures/direction.json`.

- Existing tests that script a markdown direction reply, such as `reply('Goal: a')`, change it to a fenced valid direction, and their asserts on `direction` follow. The `intake brief` test asserts the new BOARD_FIRST words instead of `six heads`. Keep the test names.
- The `intake failures` test keeps its name. Where it expects a failed record from a reply, it scripts two failing replies. Its blank case scripts `reply('   ')` twice and expects a `failed` record with the error `the direction does not pass the check: the reply is empty`, after exactly two sessions. Its first case, a session that is not ok, still fails after one session with `the intake session ended with error`.
- New tests:
  - `intake json direction: ...`. A fenced valid reply leaves a waiting record whose `direction` is exactly `JSON.stringify` of the parsed object, after one session. The prompt holds `## Direction shape`, every line of `DIRECTION_SHAPE`, `one fenced block with the info word json` and `in English`.
  - `intake json retry: ...`.
    - A markdown reply followed by a valid one gives a waiting record after exactly two sessions, and the second prompt holds `It did not pass the check: the json does not parse`.
    - Two markdown replies give a failed record with the error `the direction does not pass the check: the json does not parse`, after exactly two sessions.
    - A markdown reply followed by a session that is not ok gives a failed record with the error `the intake session ended with error`, after exactly two sessions.
  - `intake json choices: ...`.
    - A yes with `choices: [{point: 1, option: 1}, {point: 0, option: 0}]` on the example stores the two choices sorted.
    - The goals prompt holds `## The owner's choices`, ``- How does a Ready card show it is half built? Picked: A label resumes`` and the new `BOARD_GOALS` line exactly.
    - A pick `{point: 0, option: 5}` is refused with nothing written and no session.
    - A yes `{ id, choices: [], extra: 'x' }` is refused with the same error that a yes `{ id, extra: 'x' }` gives, with nothing written and no session.
    - A record whose intake reply was `{"title": "t", "summary": "s"}` in a fenced block refuses a yes with `choices: [{point: 0, option: 0}]` with `the direction has no open points`, with nothing written and no session.
    - A yes without choices stores `choices: []`.
  - `intake json old record: ...`. A record on disk with `direction: 'Goal: a'` and no `choices` field reads with `readIntakes`, takes a plain yes, and refuses a yes with picks with `the direction has no open points`.

### t3

`skills/plan/SKILL.md`. It stays at most 80 lines, and every pinned text in Read first stays once.

- Line 9 becomes `Work through the three steps in order. Write in English, whatever language the idea is in: the direction, every goal and what you tell the human.`
- Step 1 keeps its first paragraph. Then:

  ```
  Write the direction as one JSON object in the direction shape of the session brief, and nothing else yet:

  - **Title** and **Summary**: the idea in your own words, a title of at most 8 words and at most two sentences.
  - **In**: what the change covers.
  - **Out**: what it leaves alone, with the reason.
  - **Done when**: what the human runs or sees when it is done.
  - **Parts**: only for an idea that is too big for one plan of at most 2 checkpoints and 5 tasks: the goals it becomes, one line each, in build order. Each part ships on its own and is worth having without the later ones.
  - **Open points**: what you do not know. Each is a question with two to four options, and you mark the one you advise. The human may pick an option; a point left unpicked goes into its goal, and the planner settles it.
  - **Labels**, **Before and after** and **Evidence**: when they help the human see the change at a glance.

  In a terminal, write the object to the direction file of the session brief, run its show command until it prints the direction, and reply with what it printed, as it is. On the board, the brief says how to reply.
  ```

  The wait line follows as today.
- In step 2, the open point bullet becomes ``- each open point the human did not pick, as `Open point for the planner: <the point>.`;``. After it comes ``- each option the human picked, as `Owner choice: <the question> <the option>.`;``.
- `test/plan-skill.test.ts`:
  - `AGREED` follows the new text.
  - The test `plan skill intent` keeps its name and checks, in order, `**Title**`, `**In**`, `**Out**`, `**Done when**`, `**Parts**` and `**Open points**`.
  - New `plan skill json: ...` checks:
    - line 9 holds `Write in English, whatever language the idea is in`;
    - the intent section holds `one JSON object in the direction shape of the session brief` and `reply with what it printed, as it is`;
    - step 2 holds the Owner choice bullet.

`src/cmd/plan.ts`:

- `opening` puts `## Direction shape`, an empty line, the `DIRECTION_SHAPE` lines and an empty line between the idea lines and `## This repo`.
- After `- Root:` come `- Direction file: .selfwind/direction.json` and `- Show command: node <bin> plan --show .selfwind/direction.json`, then the Start command line, which stays last.
- `main` takes `--show <file>`. It is refused with the usage and exit 2 when it comes with an idea, with `--print`, twice, or without a file.
  - It reads the file. A file that cannot be read writes its message to stderr and exits 1.
  - It runs `directionOf` on the text. An error writes `the direction does not pass the check: <error>` to stderr, writes nothing to stdout, and exits 1.
  - Otherwise it writes `directionText(direction)` and a line break to stdout, and exits 0.
- `USAGE` becomes `usage: selfwind plan "<idea>" [--print] | selfwind plan --show <file>`.
- `test/plan-cmd.test.ts`:
  - The test `opening: the brief holds the idea, the root and the start command` keeps its name and its other asserts. Its `brief` list becomes `# Session brief`, ``, `## Idea`, ``, the idea, ``, `## Direction shape`, ``, every `DIRECTION_SHAPE` line, ``, `## This repo`, ``, `- Root: <root>`, `- Direction file: .selfwind/direction.json`, `- Show command: node <bin> plan --show .selfwind/direction.json`, `- Start command: node <bin> start "<goal>"` and ``.
  - The test `intake entry` keeps its name; its asserts follow the new brief, which still ends with the Start command.
  - New `show entry: ...` spawns `node bin/selfwind.ts plan --show <file>`:
    - `test/fixtures/direction.json` prints exactly `directionText` of the example and a line break, with exit 0;
    - a markdown file exits 1 with the reason on stderr and empty stdout;
    - a path that does not exist exits 1 with a non-empty stderr and empty stdout;
    - `--show` with an idea, `--show <file> --print`, `--show <file> --show <file>`, and `--show` without a file each exit 2 with the usage on stderr.
  - New `show brief: ...` checks `opening()`: it holds `## Direction shape`, every shape line, the Direction file line and the Show command line naming the bin, and its last non-empty line is the Start command.

`docs/commands.md` and `DOC` in `test/commands-doc.test.ts`: the plan line keeps its start. It ends with a new sentence: ``With `--show <file>` it prints a direction file as plain text and starts nothing: the plan session uses it to show its direction in a terminal.``

### t4

Read first: `DESIGN.md`, `design/project/Board.dc.html`

`src/board.ts` `SCRIPT`:

- `viewOf(text)` gives the parsed object when `text` is a string that starts with `{`, parses with `JSON.parse`, and has a string `title` and a string `summary`. Otherwise it gives `null`. Every block below is drawn only when its value has the expected type (a list block only when its value is a list, `beforeAfter` only when both pictures are objects with a list of lanes), so a broken record never throws.
- `recordOf(rec)`: for a `waiting` record whose `viewOf` is not `null`, draw the view below in place of the repo chip, `p.intake-idea` and `pre.direction`. Every other record keeps today's DOM node for node. The pinned lines stay, for example inside an `if`.
- The view, as children of the box, in order:
  1. `div.dir-labels`: `span.chip.chip-0` with `nameOf(rec.repo)`, `span.chip.chip-bug` `bug` when `labels.bug`, `span.chip.chip-plans` `<n> plan` or `<n> plans`, and `span.dir-state` `waiting for your yes`.
  2. `h3.dir-title`.
  3. `p.dir-idea` `Your idea: “<cut>”`. The text is `view.idea` when it is a string, else `rec.idea`. The cut is that text when it has at most 120 characters. Otherwise take its first 120 characters, cut them at their last space and drop that space (keep all 120 when they hold no space), and add `…`.
  4. `p.dir-summary`.
  5. `div.dir-sec` with `p.dir-head` `What changes`, then `div.dir-ba`. That holds `div.dir-box.dir-before` and `div.dir-box.dir-after`, with `div.dir-arrow` `→` between them. Each box holds:
     - `span.dir-lab` with the label;
     - `div.dir-lanes`, which holds a `div.dir-lane` per lane: `span.dir-ln` with the name, then `span.mini`, `span.mini.mini-run` or `span.mini.mini-wrong` per card. The card text is followed by ` ` and `▰` × done, `▱` × (total − done), ` done/total` when the card has progress; a card without progress shows only its text.
  6. `div.dir-cols` with two `div.dir-sec`: `In` with `table.dir-in`, and `Out` with `table.dir-out`. Each item is a `tr` with a `td` `✓` or `–` and a `td` with the inline text.
  7. `div.dir-sec` `Done when` with `div.dir-check` and a `div` with the inline text per item.
  8. `div.dir-sec` `Open points · the planner decides, unless you pick`. Each point is a `div.dir-q` with a `p` (inline text) and `div.dir-opts`.
     - Each option is a `button.opt` made with `button()`, so its `type` is `button`, with `data-point` and `data-option` set by `setAttribute` as strings, such as `'0'`. The recommended one has class `opt opt-rec` and the text `★ <option>`.
     - Each button has `aria-pressed` `true` or `false`.
  9. `div.dir-sec` `Evidence` with `div.dir-refs` and a `code` per item.
  10. `div.dir-sec` `Parts` with `ol.dir-parts` and an `li` per part.
  11. The error line `p.refused` when `rec.error` is set, and the hidden `div.correct` as today.
  12. `div.dir-btns` with Yes, start it (`follow`), Correct it (`reply`) and Cancel (`dir-x`), each with today's behaviour.
- Inline text: split on `` ` ``. The odd parts become `code` elements and the even parts `span` elements, all through `textContent`. An empty part makes no element. When the split gives an even number of parts, the last backtick was unmatched: the last part joins the part before it, with a backtick between them, as one `span`.
- Picks:
  - `var picks = {};` is kept by record id across redraws, as `{ <point>: <option> }`.
  - A click on a pill picks it. A click on the picked pill unpicks it. A click on another option of the same point moves the pick. Each click sets `aria-pressed` on the buttons of that point.
  - A redraw sets `aria-pressed` from `picks`.
  - Yes, start it posts `{ id }`, plus `choices: [{point, option}, ...]` sorted by point when there is a pick. The Send of a correction posts `{ id, correction }`, plus the same `choices`.
  - An ok reply deletes `picks[rec.id]`.
- CSS: add the rules for the classes above with the look values of Read first, including at least these exact rules:
  - `.dir-cols { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; }`
  - `.dir-ba { display: grid; grid-template-columns: 1fr 40px 1fr; gap: 12px; align-items: center; }`
  - `.opt[aria-pressed="true"] { background: var(--yellow); color: var(--ground); border-color: var(--yellow); }`
  - `@media (max-width: 640px) { .dir-cols, .dir-ba { grid-template-columns: 1fr; } .dir-arrow { transform: rotate(90deg); } }`

  `.direction` and the other rules of today stay. No new URL comes into the page.
- `test/board.test.ts`. The existing tests stay and pass as they are: their markdown directions take the old path. New tests read the example from `test/fixtures/direction.json`:
  - `glance direction view: ...`. A waiting record with `JSON.stringify(example)` and an `idea` other than the example's draws, in order:
    - the labels row (`r`, `bug`, `1 plan`, `waiting for your yes`);
    - the title, the idea quote `Your idea: “<the example's idea>”` and the summary;
    - the before box with 4 cards (1 `mini-run` with the text exactly `#44 building`, 3 `mini-wrong`) and the after box with the card text `#40 ▰▰▱ 2/3`;
    - In and Out with 3 rows each, 3 Done when lines, 2 open points with the pills `★ Board only` and `Both`, and 4 evidence `code` elements;
    - the buttons row.

    The `★ Board only` button has `type` `button`, `data-point` `0` and `data-option` `0`; `Both` has `data-point` `0` and `data-option` `1`. There is no `pre.direction`, and every node's `innerHTML` is `''`. A waiting record with `direction: 'Goal: z'` still shows `pre.direction` with `Goal: z` and `p.intake-idea`.
  - `glance direction edges: ...`. It checks:
    - `{"title": 1, "summary": "s"}` and `{"title": "t"}` as the direction each show `pre.direction` with that text and `p.intake-idea`.
    - `{"title": "t", "summary": "s", "in": "x", "openPoints": "x", "beforeAfter": {"before": null}}` draws without throwing: it has `h3.dir-title` and `p.dir-summary`, and no `div.dir-ba`, `table.dir-in` or `div.dir-q`.
    - With no `idea` in the view and a record idea of `abcd ` × 40, trimmed, the quote is `Your idea: “` + `abcd ` × 23 + `abcd…”`.
    - Labels `{bug: false, plans: 3}` give `3 plans` and no `span.chip-bug`.
    - The example with `parts: ['a', 'b']` draws `ol.dir-parts` with two `li`, `a` and `b`, after the Evidence section.
    - The example with `error: 'went wrong'` draws `p.refused` `went wrong` before `div.dir-btns`.
  - `glance direction code: ...`. The out item ``` `answer` and `boardAnswer`: they only write and wake ``` gives `code` `answer`, `span` ` and `, `code` `boardAnswer` and `span` `: they only write and wake`. The item ``x `y` z `w`` gives `span` `x `, `code` `y` and `span` `` z `w``.
  - `glance direction pills: ...`. It checks, in order:
    - Yes with no pick posts `{ id }`.
    - A click on `Both` sets it pressed. A click on `★ Board only` moves the pick, and a second click unpicks it.
    - Picks on both points survive a new `/intake/list` redraw.
    - Yes posts `{ id, choices: [{point: 0, option: 1}, {point: 1, option: 0}] }`.
    - After that yes gets an ok reply, a new `/intake/list` redraw with the same record still waiting shows every pill with `aria-pressed` `false`.
    - Send of a correction posts the correction with the choices picked for it.
  - `glance direction css: ...`. The four exact rules above are in the page. Every `http://` or `https://` in the page is the one Google Fonts link of today, which the test holds as its own literal, and it stands once.
  - `glance direction artboard: ...`. It reads `design/project/Board.dc.html` and checks:
    - it holds `waiting for your yes`, the example's title `Only the plan being built stands in Building`, `★ Board only` and a `Cancel` button in the waiting branch;
    - it no longer holds a button with the text `No`;
    - `The evidence shows a fault, so no yes is needed.` and `Skip ahead` each still stand once.

`design/project/Board.dc.html`: in the Intake now panel, a waiting feature intake shows the direction view in place of the `{{ cur.text }}` span. It uses example data from the example in Read first, in inline styles with the look values: labels, title, idea quote, summary, before and after, In and Out, Done when, open points with pills, evidence and the buttons row. The No button becomes the small Cancel link. The bug branch and the rest of the artboard stay.

## Checkpoints

```json
[
  {"id":"c1","title":"The intake gives a checked JSON direction, takes the owner's picks, and the terminal prints it as plain text","delivers":"The board intake session replies with the direction as JSON in English. It is checked by a zero-dependency validator with one retry, and is kept in the record. A yes may carry picked options, which reach the goals session as the owner's choices. Old markdown records still read and take a yes. selfwind plan tells its session to write the direction file and show it with selfwind plan --show, which prints the JSON as plain text.","use":["node","bin/selfwind.ts","plan","--show","test/fixtures/direction.json"],"status":"done","commit":"aa4424ebc09ab94f54c8fa6f835a8fea6b9dc2a1","evidence":"2026-12-03T21:08:32.701Z: 25 of 25 criteria proved. Tokens 8144852, wall clock 1425 s, human touches 0. Levels: t1 haiku/low, t2 haiku/low, t3 haiku/low, reviewer haiku/high."},
  {"id":"c2","title":"The board draws the direction at a glance","delivers":"The New goal panel draws a JSON direction block by block in the Night shift style: labels, title, idea quote, summary, before and after with an arrow, In and Out side by side (stacked on a phone), Done when, open points with option pills that go with Yes, start it, evidence chips and the button row. An old markdown direction still shows as plain text. The Board artboard shows the view.","use":["node","--test","--test-name-pattern","glance direction","test/board.test.ts"],"status":"done","commit":"c5aeb57b70bbd3c0d4442c33cef2786c444076fc","evidence":"2026-12-03T21:22:49.656Z: 9 of 9 criteria proved. Tokens 5077117, wall clock 856 s, human touches 0. Levels: t4 sonnet/high, reviewer opus/high."}
]
```

## How it runs

1. **c1** has three tasks. t1 runs first and writes `src/direction.ts` and `test/fixtures/direction.json`. t2 and t3 then run side by side, because both import `src/direction.ts`, their tests read the fixture, and they own no file in common.
2. **c2** has one task. It builds on the stored JSON direction and the `choices` field of the yes from t2, and its tests read the fixture from c1. It imports nothing from `src/direction.ts`: the page script reads the JSON itself.
3. For each checkpoint the driver does the rest in its fixed order:
   - build the tasks in scratch worktrees and promote the files they own;
   - prove the criteria;
   - have a fresh reviewer with no write tools read the diff;
   - run the `use` command, then commit.
4. The `use` of c1 prints the example through the real entry point. The `use` of c2 runs the board script against the fake DOM.
5. This plan names no manual action. Publishing the changed artboard to the canvas stays the human step that `DESIGN.md` describes.

## The proof

```json
[
  {"id":"dir-shape","task":"t1","claim":"DIRECTION_SHAPE holds the shape of Read first word for word.","test":["node","--test","--test-name-pattern","direction blocks:","test/direction.test.ts"],"mutation":{"file":"src/direction.ts","intent":"Change one word in the title line of DIRECTION_SHAPE.","find":"the idea in at most 8 words.","replace":"the idea in at most 9 words."},"status":"passed","evidence":"2026-12-03T21:02:36.255Z test 123 ms, changed run exit 1"},
  {"id":"dir-blocks-required","task":"t1","claim":"A direction needs a title and a summary, and every other block may be left out.","test":["node","--test","--test-name-pattern","direction blocks:","test/direction.test.ts"],"mutation":{"file":"src/direction.ts","intent":"Accept a direction without a summary.","find":"const REQUIRED = ['title', 'summary'];","replace":"const REQUIRED = ['title'];"},"status":"passed","evidence":"2026-12-03T21:02:36.504Z test 121 ms, changed run exit 1"},
  {"id":"dir-blocks-unknown","task":"t1","claim":"A key outside the block types, such as chart, is refused.","test":["node","--test","--test-name-pattern","direction blocks:","test/direction.test.ts"],"mutation":{"file":"src/direction.ts","intent":"Skip the check for unknown keys at the top level.","find":"if (!KEYS.includes(k))","replace":"if (false)"},"status":"passed","evidence":"2026-12-03T21:02:36.751Z test 120 ms, changed run exit 1"},
  {"id":"dir-limits-title","task":"t1","claim":"A title of more than 8 words is refused.","test":["node","--test","--test-name-pattern","direction limits:","test/direction.test.ts"],"mutation":{"file":"src/direction.ts","intent":"Allow a title of 9 words.","find":"if (n > 8)","replace":"if (n > 9)"},"status":"passed","evidence":"2026-12-03T21:02:37.009Z test 125 ms, changed run exit 1"},
  {"id":"dir-limits-summary","task":"t1","claim":"A summary of more than two sentences is refused.","test":["node","--test","--test-name-pattern","direction limits:","test/direction.test.ts"],"mutation":{"file":"src/direction.ts","intent":"Allow three sentences in the summary.","find":"if (sentences > 2)","replace":"if (sentences > 3)"},"status":"passed","evidence":"2026-12-03T21:02:37.265Z test 127 ms, changed run exit 1"},
  {"id":"dir-limits-options","task":"t1","claim":"An open point needs a recommended index inside its options.","test":["node","--test","--test-name-pattern","direction limits:","test/direction.test.ts"],"mutation":{"file":"src/direction.ts","intent":"Accept a recommended index equal to the number of options.","find":"x >= n)","replace":"x > n)"},"status":"passed","evidence":"2026-12-03T21:02:37.529Z test 135 ms, changed run exit 1"},
  {"id":"dir-limits-card","task":"t1","claim":"A mini card's progress has done at most total.","test":["node","--test","--test-name-pattern","direction limits:","test/direction.test.ts"],"mutation":{"file":"src/direction.ts","intent":"Accept a progress whose done is larger than its total.","find":"x > total)","replace":"x > total + 99)"},"status":"passed","evidence":"2026-12-03T21:02:37.776Z test 121 ms, changed run exit 1"},
  {"id":"dir-reply-last","task":"t1","claim":"The direction is read from the last json block of the reply, or from the whole reply when it has none.","test":["node","--test","--test-name-pattern","direction reply:","test/direction.test.ts"],"mutation":{"file":"src/direction.ts","intent":"Read the first json block of the reply instead of the last.","find":"blocks[blocks.length - 1]","replace":"blocks[0]"},"status":"passed","evidence":"2026-12-03T21:02:38.020Z test 117 ms, changed run exit 1"},
  {"id":"dir-text-blocks","task":"t1","claim":"The plain text shows each block of the example in its fixed form and order.","test":["node","--test","--test-name-pattern","direction text:","test/direction.test.ts"],"mutation":{"file":"src/direction.ts","intent":"Leave the Done when block out of the plain text.","find":"if (d.doneWhen)","replace":"if (false)"},"status":"passed","evidence":"2026-12-03T21:02:38.252Z test 115 ms, changed run exit 1"},
  {"id":"dir-text-plain","task":"t1","claim":"The plain text holds no backtick.","test":["node","--test","--test-name-pattern","direction text:","test/direction.test.ts"],"mutation":{"file":"src/direction.ts","intent":"Keep the backticks of an item in the plain text.","find":".replace(/`/g, '')","replace":".replace(/`x/g, '')"},"status":"passed","evidence":"2026-12-03T21:02:38.479Z test 111 ms, changed run exit 1"},
  {"id":"dir-choices-range","task":"t1","claim":"A pick must name an option that its open point has.","test":["node","--test","--test-name-pattern","direction choices:","test/direction.test.ts"],"mutation":{"file":"src/direction.ts","intent":"Accept an option index past the last option of its point.","find":"p.option >= op.options.length","replace":"p.option > op.options.length"},"status":"passed","evidence":"2026-12-03T21:02:38.707Z test 114 ms, changed run exit 1"},
  {"id":"dir-choices-twice","task":"t1","claim":"An open point is picked at most once.","test":["node","--test","--test-name-pattern","direction choices:","test/direction.test.ts"],"mutation":{"file":"src/direction.ts","intent":"Accept two picks for the same open point.","find":"if (seen.has(p.point))","replace":"if (false)"},"status":"passed","evidence":"2026-12-03T21:02:38.942Z test 112 ms, changed run exit 1"},
  {"id":"intake-json-stored","task":"t2","claim":"A reply that passes the check leaves a waiting record whose direction is the checked object as JSON text.","test":["node","--test","--test-name-pattern","intake json direction:","test/intake.test.ts"],"mutation":{"file":"src/intake.ts","intent":"Store the trimmed reply text instead of the checked direction.","find":"direction: JSON.stringify(got.direction), error: null","replace":"direction: first.text, error: null"},"status":"passed","evidence":"2026-12-03T21:02:39.294Z test 174 ms, changed run exit 1"},
  {"id":"intake-json-brief","task":"t2","claim":"The board brief asks for one json block in English and holds the direction shape.","test":["node","--test","--test-name-pattern","intake json direction:","test/intake.test.ts"],"mutation":{"file":"src/intake.ts","intent":"Leave the direction shape lines out of BOARD_FIRST.","find":"...DIRECTION_SHAPE,","replace":"'the direction shape is left out',"},"status":"passed","evidence":"2026-12-03T21:02:39.626Z test 168 ms, changed run exit 1"},
  {"id":"intake-json-retry","task":"t2","claim":"A reply that fails the check gets exactly one more session, whose prompt names the reason.","test":["node","--test","--test-name-pattern","intake json retry:","test/intake.test.ts"],"mutation":{"file":"src/intake.ts","intent":"Fail the record after the first reply that fails the check, without a second session.","find":"const again = await runSession(root, id, ","replace":"settle(home, root, id, { state: 'failed', error: 'stopped' }, d); return; const again = await runSession(root, id, "},"status":"passed","evidence":"2026-12-03T21:02:39.998Z test 185 ms, changed run exit 1"},
  {"id":"intake-json-retry-fail","task":"t2","claim":"Two replies that fail the check leave a failed record with the reason.","test":["node","--test","--test-name-pattern","intake json retry:","test/intake.test.ts"],"mutation":{"file":"src/intake.ts","intent":"Store the second reply as the direction even when it fails the check.","find":"{ state: 'failed', error: `the direction does not pass the check: ${got.error}` }","replace":"{ state: 'waiting', direction: again.text, error: null }"},"status":"passed","evidence":"2026-12-03T21:02:40.354Z test 176 ms, changed run exit 1"},
  {"id":"intake-json-choices-prompt","task":"t2","claim":"The picked options reach the goals prompt as the owner's choices.","test":["node","--test","--test-name-pattern","intake json choices:","test/intake.test.ts"],"mutation":{"file":"src/intake.ts","intent":"Call goalsPrompt without the choices of the record.","find":"rec.answer, rec.choices ?? []);","replace":"rec.answer, []);"},"status":"passed","evidence":"2026-12-03T21:02:40.764Z test 204 ms, changed run exit 1"},
  {"id":"intake-json-choices-refuse","task":"t2","claim":"A pick that does not match the stored direction is refused, and nothing is written.","test":["node","--test","--test-name-pattern","intake json choices:","test/intake.test.ts"],"mutation":{"file":"src/intake.ts","intent":"Go on with an empty list of choices when choicesOf gives an error.","find":"if ('error' in picked) throw new Refusal(picked.error);","replace":"if ('error' in picked) return [];"},"status":"passed","evidence":"2026-12-03T21:02:41.191Z test 220 ms, changed run exit 1"},
  {"id":"intake-json-old","task":"t2","claim":"A record with a markdown direction and no choices field still reads and still takes a yes.","test":["node","--test","--test-name-pattern","intake json old record:","test/intake.test.ts"],"mutation":{"file":"src/intake.ts","intent":"Require the choices field in isIntake.","find":"(r.choices === undefined || (Array.isArray(r.choices) && r.choices.every(isChoice)))","replace":"Array.isArray(r.choices) && r.choices.every(isChoice)"},"status":"passed","evidence":"2026-12-03T21:02:41.508Z test 162 ms, changed run exit 1"},
  {"id":"show-entry-text","task":"t3","claim":"selfwind plan --show prints the plain text of a valid direction file and exits 0.","test":["node","--test","--test-name-pattern","show entry:","test/plan-cmd.test.ts"],"mutation":{"file":"src/cmd/plan.ts","intent":"Print the file text as it is instead of directionText.","find":"directionText(got.direction)","replace":"JSON.stringify(got.direction)"},"status":"passed","evidence":"2026-12-03T21:02:42.653Z test 571 ms, changed run exit 1"},
  {"id":"show-entry-refuse","task":"t3","claim":"A file that fails the check exits 1 with the reason on stderr and nothing on stdout.","test":["node","--test","--test-name-pattern","show entry:","test/plan-cmd.test.ts"],"mutation":{"file":"src/cmd/plan.ts","intent":"Return 0 after writing the reason of a file that fails the check.","find":"if ('error' in got) {","replace":"if ('error' in got) { process.stderr.write(`the direction does not pass the check: ${got.error}\\n`); return 0;"},"status":"passed","evidence":"2026-12-03T21:02:43.812Z test 577 ms, changed run exit 1"},
  {"id":"show-brief","task":"t3","claim":"The terminal brief holds the direction shape, the direction file and the show command, and still ends with the start command.","test":["node","--test","--test-name-pattern","show brief:","test/plan-cmd.test.ts"],"mutation":{"file":"src/cmd/plan.ts","intent":"Leave the Show command line out of the brief.","find":"`- Show command: node ${bin} plan --show .selfwind/direction.json`,","replace":"...[],"},"status":"passed","evidence":"2026-12-03T21:02:44.058Z test 123 ms, changed run exit 1"},
  {"id":"skill-json-terminal","task":"t3","claim":"Step 1 asks for the direction as JSON in the brief's shape and has the terminal session reply with what the show command printed.","test":["node","--test","--test-name-pattern","plan skill json:","test/plan-skill.test.ts"],"mutation":{"file":"skills/plan/SKILL.md","intent":"Let the terminal session reply with the JSON object instead of what the show command printed.","find":"reply with what it printed, as it is.","replace":"reply with the JSON object, as it is."},"status":"passed","evidence":"2026-12-03T21:02:44.279Z test 106 ms, changed run exit 1"},
  {"id":"skill-english","task":"t3","claim":"The skill writes in English whatever language the idea is in.","test":["node","--test","--test-name-pattern","plan skill json:","test/plan-skill.test.ts"],"mutation":{"file":"skills/plan/SKILL.md","intent":"Write to the human in their language again, in the line under the title.","find":"Write in English, whatever language the idea is in:","replace":"Write to the human in their language:"},"status":"passed","evidence":"2026-12-03T21:02:44.513Z test 105 ms, changed run exit 1"},
  {"id":"skill-owner-choice","task":"t3","claim":"Step 2 puts each picked option into its goal as Owner choice.","test":["node","--test","--test-name-pattern","plan skill json:","test/plan-skill.test.ts"],"mutation":{"file":"skills/plan/SKILL.md","intent":"Drop the Owner choice bullet from step 2.","find":"each option the human picked, as","replace":"each option the human dropped, as"},"status":"passed","evidence":"2026-12-03T21:02:44.730Z test 107 ms, changed run exit 1"},
  {"id":"glance-view-blocks","task":"t4","claim":"A waiting record with a JSON direction draws every block of the example as text, with the button row.","test":["node","--test","--test-name-pattern","glance direction view:","test/board.test.ts"],"mutation":{"file":"src/board.ts","intent":"Leave the Evidence block out of the view.","find":"if (Array.isArray(view.evidence)) {","replace":"if (false) {"},"status":"passed","evidence":"2026-12-03T21:21:32.912Z test 193 ms, changed run exit 1"},
  {"id":"glance-view-old","task":"t4","claim":"A waiting record whose direction is not JSON still shows it as plain text in the pre.","test":["node","--test","--test-name-pattern","glance direction view:","test/board.test.ts"],"mutation":{"file":"src/board.ts","intent":"Let viewOf give an empty view for text that does not parse instead of null.","find":"try { v = JSON.parse(text); } catch (e) { return null; }","replace":"try { v = JSON.parse(text); } catch (e) { return {}; }"},"status":"passed","evidence":"2026-12-03T21:21:33.246Z test 160 ms, changed run exit 1"},
  {"id":"glance-view-broken","task":"t4","claim":"A JSON direction whose blocks have the wrong type draws its title and summary without throwing.","test":["node","--test","--test-name-pattern","glance direction edges:","test/board.test.ts"],"mutation":{"file":"src/board.ts","intent":"Draw the In block without checking that its value is a list.","find":"var ins = Array.isArray(view.in);","replace":"var ins = view.in !== undefined;"},"status":"passed","evidence":"2026-12-03T21:21:33.587Z test 172 ms, changed run exit 1"},
  {"id":"glance-code","task":"t4","claim":"Text between backticks in an item becomes a code element.","test":["node","--test","--test-name-pattern","glance direction code:","test/board.test.ts"],"mutation":{"file":"src/board.ts","intent":"Put a backtick part into a span instead of a code element.","find":": el('code', '', parts[i]));","replace":": el('span', '', parts[i]));"},"status":"passed","evidence":"2026-12-03T21:21:33.917Z test 160 ms, changed run exit 1"},
  {"id":"glance-pills-post","task":"t4","claim":"Picked options go with Yes, start it as choices, and with no pick the yes posts only the id.","test":["node","--test","--test-name-pattern","glance direction pills:","test/board.test.ts"],"mutation":{"file":"src/board.ts","intent":"Post the yes without the picked choices.","find":"if (list.length > 0) body.choices = list;","replace":"if (false) body.choices = list;"},"status":"passed","evidence":"2026-12-03T21:21:34.277Z test 182 ms, changed run exit 1"},
  {"id":"glance-pills-keep","task":"t4","claim":"Picks stay when the list is drawn again.","test":["node","--test","--test-name-pattern","glance direction pills:","test/board.test.ts"],"mutation":{"file":"src/board.ts","intent":"Clear the picks each time the list is drawn.","find":"function drawIntakes(list) {","replace":"function drawIntakes(list) { picks = {};"},"status":"passed","evidence":"2026-12-03T21:21:34.637Z test 175 ms, changed run exit 1"},
  {"id":"glance-pills-toggle","task":"t4","claim":"A second click on a picked option unpicks it.","test":["node","--test","--test-name-pattern","glance direction pills:","test/board.test.ts"],"mutation":{"file":"src/board.ts","intent":"Keep the pick when its option is clicked a second time.","find":"if (pk[pi] === o) delete pk[pi];","replace":"if (pk[pi] === o) pk[pi] = o;"},"status":"passed","evidence":"2026-12-03T21:21:35.051Z test 243 ms, changed run exit 1"},
  {"id":"glance-css","task":"t4","claim":"In and Out and the before and after stand side by side and stack under 640px.","test":["node","--test","--test-name-pattern","glance direction css:","test/board.test.ts"],"mutation":{"file":"src/board.ts","intent":"Remove the media rule that stacks In and Out on a phone.","find":"@media (max-width: 640px) {","replace":"@media (max-width: 6px) {"},"status":"passed","evidence":"2026-12-03T21:21:35.370Z test 158 ms, changed run exit 1"},
  {"id":"glance-artboard","task":"t4","claim":"The Board artboard shows the direction view with a Cancel link in place of the No button, and keeps the bug branch.","test":["node","--test","--test-name-pattern","glance direction artboard:","test/board.test.ts"],"mutation":{"file":"design/project/Board.dc.html","intent":"Put the No button back in place of the Cancel link in the waiting branch.","find":"padding: 9px 4px; cursor: pointer\">Cancel</button>","replace":"padding: 9px 14px; cursor: pointer\">No</button>"},"status":"passed","evidence":"2026-12-03T21:21:35.817Z test 178 ms, changed run exit 1"}
]
```

`find` and `replace` start empty. The builder picks the one line that does each intent, tries its pins with the pins command, and hands them in with its reply.

## Review and hand over

The reviewer gets each checkpoint's records and the diff, and answers:

- Does each test really test its claim, and does each pin match its intent and change behaviour?
- **Validator.** Does it use no dependency, refuse every unknown key at every level (so `chart` too), and name the path in each error? Does `DIRECTION_SHAPE` match the shape in Read first word for word?
- **Retry.** Is there exactly one retry, never a third session, and does every session write its ledger line?
- **Choices.** Is a pick checked against the stored direction, and does a refusal write nothing and start no session? Does an unknown key in the yes body still refuse?
- **Old records.** Does a record without `choices`, with a markdown direction, still read, show as plain text, and take a yes?
- **Terminal.** Does `--show` print nothing on stdout for a bad file? Does the brief still end with the Start command? Is the skill at most 80 lines, in English?
- **Escaping.** Does the board set every text with `textContent`, with no `innerHTML` on the intake list?
- **Pins.** Does every pinned text of an older plan still stand exactly once?
- **Look.** Do the view and `Board.dc.html` match each other, the look values in Read first, and the tokens of `DESIGN.md`? Is anything secret-shaped in the diff?

Hand over: the plan file and git are the whole state.

**The owner's check.**

1. Run `node bin/selfwind.ts plan --show test/fixtures/direction.json`. It prints the example as plain text, with no `**` and no backticks.
2. With `selfwind daemon` running, open the board, click + New goal, and give an idea in Dutch. The direction shows in English, block by block, in the Night shift style. In and Out stack on a phone.
3. Pick an option on one open point and click Yes, start it. The new goal holds `Owner choice:` for that point and `Open point for the planner:` for the other.
4. An intake record from before this change still shows its text.
5. After that, publish the changed `design/project/Board.dc.html` to the canvas, as `DESIGN.md` says.

**Left out on purpose:**

- A chart block, for example tokens per plan, is left for later, as the goal says. The validator refuses it until a later plan adds it.
- The bug evidence of the skill (Happened, Expected, Log, Commit, Ledger) stays as it is. A bug that shows a fault goes on to its goal without a direction, as today.
