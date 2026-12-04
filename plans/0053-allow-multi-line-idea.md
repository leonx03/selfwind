# Allow a multi-line idea in the direction

## Goal

An idea that the owner types over several lines on the board must reach its direction with those lines intact. Today `checkDirection` in `src/direction.ts` holds every text to one line, the idea too, so a direction that copies the owner's lines fails with `idea must be one line` and costs a retry session, or the session squashes the idea into one line. After this change the `idea` field may hold line breaks, and an empty or blank idea is still refused. `DIRECTION_SHAPE` says that every text except idea is one line, so the session copies the owner's lines as written. `directionText` prints a multi-line idea as indented lines under `Your idea:`, and the direction card on the board shows the idea with its line breaks. Every other direction text stays one line, and the one-line rule for goals in `goalsOf`, the board textarea and the 8000 character `MAX_IDEA` cap stay as they are. Both open points are settled as advised. The idea keeps its cap of 300 characters, and the shape tells the session to cut a longer idea and end it with `…`. The board shows at most 4 lines of the idea and then cuts with `…`, and each shown line keeps today's cut at 120 characters. It works when a multi-line board idea gets its direction on the first session, when the direction card shows `Your idea:` with the owner's line breaks, when `selfwind plan --show` prints a multi-line idea as indented lines, and when `npm test` passes with the new tests.

## Read first

- The id of this plan is `0053-allow-multi-line-idea`.
- `src/direction.ts`:
  - `DIRECTION_SHAPE` (lines 18–32): the idea line and the last line change.
  - `str` (lines 50–55): the one-line rule is `/[\r\n]/.test(v)`, and the cap defaults to 300.
  - `CHECKS.idea` (line 155): calls `str` with the defaults today.
  - `directionText` (lines 216–239): the head group holds the title, the labels, the idea line and the summary.
- `test/direction.test.ts`: the helpers `fresh` and `refuses`, and the literals `SHAPE` and `EXPECTED_TEXT`.
- `src/board.ts`:
  - the CSS line `.dir-idea { … }` (line 455);
  - in `SCRIPT`, `cutIdea` (lines 883–888) and the idea lines of `drawView` (lines 992–993);
  - `waitRow` (line 1160) also uses `cutIdea`, and it does not change.
  - `SCRIPT` is a list of quoted JS lines in ES5 style (`var`, `function`). Mind the escaping of backslashes and quotes.
- `test/board.test.ts`: `boardRig`, `intakeRec`, `drawEach`, `classed`, `treeOf`, `pageHtml`, and the two tests whose names start with `glance direction edges:` that check the cut at 120 characters.
- `design/project/Board.dc.html` line 104: the idea quote of the direction view.
- `src/intake.ts` and `src/cmd/plan.ts` spread `DIRECTION_SHAPE` into their prompts, and their tests import it. They follow the new shape with no change. No task owns them.

**Rules for both tasks**

- TypeScript that Node 24 runs directly. No build step and no new dependency.
- Tests use `node:test` and `node:assert/strict`. New tests go at the end of their file.
- Each new test has a name that starts with the pattern of its criterion's `test` command. No other test name in that file contains that pattern.
- An existing test does not change, except where a task says so.
- Run your own test files in full before you reply. Start no session and no daemon.

**Pinned lines.** No pinned line changes, so no older plan gets a Replaced line. Each pinned text must still stand exactly once in its file. A pin is a substring, so new code must not repeat one. Check with `node --test test/plans-record.test.ts`. The pins next to the change:

- `src/direction.ts`, all from `plans/0051-intake-direction-at-a-glance-today-the.md`:
  - `the idea in at most 8 words.`
  - `const REQUIRED = ['title', 'summary'];`
  - `if (!KEYS.includes(k))`
  - `if (n > 8)`
  - `if (sentences > 2)`
  - `x >= n)` (a new `max >= n)` would repeat it)
  - `x > total)`
  - `blocks[blocks.length - 1]`
  - `if (d.doneWhen)`
  - ``.replace(/`/g, '')``
  - `p.option >= op.options.length`
  - `if (seen.has(p.point))`
- `src/board.ts`: `line-height: 1.25; white-space: pre-line; margin: 0; }`, pinned by `intake-idea-breaks` of `plans/0052-keep-line-breaks-idea.md`. The new `.dir-idea` line must not repeat it.
- `design/project/Board.dc.html`: `padding: 9px 4px; cursor: pointer">Cancel</button>` and `data-part="thumbs"`.

**The lines example.** `test/fixtures/direction-lines.json` holds this object on one line. Each `\n` in it is a JSON escape, so the parsed idea has five lines, the third one blank.

```
{"title":"Keep the lines of a typed idea","labels":{"bug":false,"plans":1},"idea":"the board squashes my idea into one line\nkeep my lines as I typed them\n\n- in the direction card\n- in the terminal","summary":"An idea typed over several lines keeps its lines in the direction. Only the idea may hold line breaks.","doneWhen":["The direction card shows the idea line by line"]}
```

## Tasks

```json
[
  {"id":"t1","checkpoint":"c1","title":"The direction check lets the idea hold line breaks, the shape says so, and the plain text prints a multi-line idea as indented lines","owns":["src/direction.ts","test/direction.test.ts","test/fixtures/direction-lines.json"],"waits":[],"why":""},
  {"id":"t2","checkpoint":"c1","title":"The direction card on the board shows the idea with its line breaks, at most 4 lines","owns":["src/board.ts","test/board.test.ts","design/project/Board.dc.html"],"waits":[],"why":""}
]
```

### t1

No exported signature changes. `checkDirection`, `directionOf` and `directionText` keep their types.

**`DIRECTION_SHAPE`.** It keeps its 13 lines. Two lines change, word for word:

- The idea line becomes `- "idea": the owner's own words, as they wrote them, with their line breaks, at most 300 characters. Cut a longer idea at a word and end it with "…".`
- The last line becomes `Every text except idea is one line and in English, with code names in backticks.`

**The check of `idea`.**

- A value that is not a string gives `idea must be text`.
- A value that is empty or blank after trimming gives `idea is empty`. An idea of only spaces and line breaks is blank.
- A value longer than 300 characters gives `idea is longer than 300 characters`. Line breaks count as characters.
- A line break (`\n`, a lone `\r` or `\r\n`) is allowed. The idea never gives `idea must be one line`.
- Every other text keeps today's rule and today's message `<path> must be one line`. The smallest way is to let `str` skip its one-line rule when asked, and to have only `CHECKS.idea` ask.

**`directionText`.**

- An idea with no `\r` and no `\n` prints as today: `Your idea: "<idea>"`.
- An idea with a line break prints the line `Your idea:` and then one line per line of the idea, in order.
  - The lines are the idea split on `\r\n`, a lone `\r` or `\n`.
  - Each line prints as two spaces, then the line with the white space at its end removed.
  - A blank line of the idea is left out, so the head stays one group with no empty line.
  - There are no quotes around the lines.
- Backticks are still removed by the pinned replace at the end.

The lines example of Read first prints exactly this:

```
Keep the lines of a typed idea
1 plan
Your idea:
  the board squashes my idea into one line
  keep my lines as I typed them
  - in the direction card
  - in the terminal
An idea typed over several lines keeps its lines in the direction. Only the idea may hold line breaks.

Done when:
  [ ] The direction card shows the idea line by line
```

**`test/fixtures/direction-lines.json`.** A new file with the lines example of Read first, as one JSON object.

**`test/direction.test.ts`.**

- The literal `SHAPE` gets the two new lines. Nothing else in an existing test changes.
- New test `direction idea lines: ...`:
  - `checkDirection` of the lines example gives `[]`.
  - The example of `direction.json` with the idea `'first line\nsecond line\n\nlast line'` gives `[]`, and so do the idea `'a\r\nb'` and the idea `'a\rb'`, with a lone `\r`.
  - `directionOf` of a reply that holds the lines example in a fenced json block gives a direction equal to the example, and its idea still holds its `\n`.
- New test `direction idea blank: ...`:
  - The ideas `''`, `'   '`, `'\n'` and `' \r\n\t\n '` each give an error list that includes `idea is empty`.
  - The idea `5` gives `idea must be text`.
- New test `direction idea cap: ...`:
  - An idea of 300 characters with a line break in it (149 × `a`, `\n`, 150 × `b`) gives `[]`.
  - The same idea with one more `b` gives a list that includes `idea is longer than 300 characters`.
- New test `direction one line: ...`. Each of these, put into a fresh copy of the example with the value `'a\nb'`, gives a list that includes `<path> must be one line`:
  - `title`
  - `summary`
  - `beforeAfter.before.label`
  - `beforeAfter.before.lanes[1].name`
  - `beforeAfter.before.lanes[1].cards[0].text`
  - `in[0]`
  - `out[0]`
  - `doneWhen[0]`
  - `openPoints[0].question`
  - `openPoints[0].options[0]`
  - `evidence[0]`
  - `parts[0]`, with `parts` set to `['a\nb', 'c']`

  `in[0]` set to `'a\rb'` gives `in[0] must be one line` too.
- New test `direction idea shape: ...`:
  - `DIRECTION_SHAPE` has 13 lines and includes both new lines exactly.
  - No line of it is `Every text is one line, in English except idea, with code names in backticks.`
- New test `direction idea text: ...`:
  - `directionText` of the lines example equals the text above, line for line. It has exactly one empty line, the one before `Done when:`.
  - A direction of title `T`, summary `S.` and idea `'a\r\nb  '` gives the lines `T`, `Your idea:`, `  a`, `  b` and `S.`.
  - A direction of title `T`, summary `S.` and idea `'a\rb\nc'`, with a lone `\r`, gives the lines `T`, `Your idea:`, `  a`, `  b`, `  c` and `S.`.

### t2

Read first: `DESIGN.md`, `design/project/Board.dc.html`

**CSS in `src/board.ts`.** Replace the `.dir-idea` line with exactly this line:

`.dir-idea { font-size: 13px; font-style: italic; color: var(--muted); border-left: 4px solid var(--muted); padding-left: 10px; white-space: pre-line; margin: 0; }`

**Script in `src/board.ts`, inside `SCRIPT`.**

- Add `function cutLines(text)` next to `cutIdea`. It takes a string and returns a string.
  1. `\r\n` and a lone `\r` count as `\n`.
  2. White space at the end of the text is removed first, so line breaks at the end make no lines.
  3. The lines are the text split on `\n`. A blank line in the middle is a line and counts.
  4. At most 4 lines show. Each shown line goes through `cutIdea`, so it keeps today's cut at 120 characters.
  5. The shown lines are joined with `\n`.
  6. When the text had more than 4 lines, white space at the end of the joined text is removed and `…` is added, unless the joined text already ends with `…`.
- In `drawView`, the idea quote uses `cutLines(idea)` in place of `cutIdea(idea)`. The line above it, which picks `view.idea` or `plain(rec.idea)`, stays.
- `cutIdea` itself and its use in `waitRow` do not change.
- No `innerHTML` anywhere.

**Tests in `test/board.test.ts`.** The existing tests stay as they are and still pass: a one-line idea gives the same quote as today. In the new tests each record is `waiting`, and its direction is `JSON.stringify({ title: 't', summary: 's', idea: <idea> })` unless the line says otherwise. The quote is the `textContent` of `p.dir-idea`.

- New test `glance idea lines: ...`:
  - The idea `'first line\nsecond line\n\nfourth line'` gives `Your idea: “first line\nsecond line\n\nfourth line”`.
  - The idea `'a\r\nb\rc'` gives `Your idea: “a\nb\nc”`.
  - A direction with no idea and a record idea of `'one\ntwo\n\n'` gives `Your idea: “one\ntwo”`.
  - The idea `'l1\nl2\nl3\nl4\nl5\nl6'` gives `Your idea: “l1\nl2\nl3\nl4…”`.
  - The idea `'l1\nl2\nl3\nl4'` gives `Your idea: “l1\nl2\nl3\nl4”`, with no `…`.
  - The idea `'a\nb\nc\n\ne\nf'` gives `Your idea: “a\nb\nc…”`.
  - Every node's `innerHTML` is `''`.
- New test `glance idea cut: ...`:
  - The idea `'short\n' + 'abcd '.repeat(40).trim()` gives `'Your idea: “short\n' + 'abcd '.repeat(23) + 'abcd…”'`.
  - The idea `'a\nb\nc\n' + 'x'.repeat(130) + '\ne'` gives `'Your idea: “a\nb\nc\n' + 'x'.repeat(120) + '…”'`, with one `…` only.
- New test `glance idea css: ...`: `pageHtml('tok')` holds the new `.dir-idea` line exactly once.
- New test `glance idea artboard: ...`: `design/project/Board.dc.html` holds `padding-left: 10px; white-space: pre-line; margin: 0">Your idea: “` exactly once.

**Artboard `design/project/Board.dc.html`.** On the idea quote of the direction view (line 104), add `white-space: pre-line` to the style, between `padding-left: 10px` and `margin: 0`. Its text and the rest of the artboard stay.

**Publishing to the canvas.** `DESIGN.md` asks that an edited artboard be published to the canvas. Do not publish it yourself: the canvas sits behind the owner's login. Change only the file in the repo. The owner publishes it after hand over, as step 3 of The owner's check says.

## Checkpoints

```json
[
  {"id":"c1","title":"A multi-line idea passes the direction check and shows with its lines in the terminal and on the board","delivers":"A direction whose idea holds line breaks passes the check on the first session, so the board intake needs no retry for it. selfwind plan --show prints such an idea as indented lines under Your idea:. The direction card on the board shows the idea with its line breaks, at most 4 lines. Every other direction text is still held to one line, and a blank idea is still refused.","use":["node","bin/selfwind.ts","plan","--show","test/fixtures/direction-lines.json"],"status":"done","commit":"fe85bb9e03f4e811204b70786e3d6e9481eb12c7","evidence":"2026-12-04T16:00:07.970Z: 10 of 10 criteria proved. Tokens 1704696, wall clock 437 s, human touches 0. Levels: t1 haiku/high, t2 haiku/low, reviewer sonnet/medium."}
]
```

## How it runs

There is one checkpoint with two tasks, and they run side by side. They own no file in common, and `src/board.ts` imports nothing from `src/direction.ts`: the page script reads the stored JSON itself. t1 changes the check, the shape and the plain text, and adds the lines example. t2 changes how the direction card draws the idea, and the artboard with it, in the same commit.

The board intake and `selfwind plan` take `DIRECTION_SHAPE` and `directionOf` from `src/direction.ts`. So after t1 the session is told to keep the owner's line breaks, and its reply passes the check without the `idea must be one line` retry. Nothing is stored differently: the direction stays the checked object as JSON text.

The `use` command prints the lines example through the real entry point, with the idea as indented lines. This plan names no manual action.

## The proof

```json
[
  {"id":"idea-lines-pass","task":"t1","claim":"A direction whose idea holds line breaks passes the check.","test":["node","--test","--test-name-pattern","direction idea lines","test/direction.test.ts"],"mutation":{"file":"src/direction.ts","intent":"Hold the idea to one line again.","find":"else if (!lines && /[\\r\\n]/.test(v))","replace":"else if (/[\\r\\n]/.test(v))"},"status":"passed","evidence":"2026-12-04T15:59:57.102Z test 123 ms, changed run exit 1"},
  {"id":"idea-blank","task":"t1","claim":"An idea that is empty or holds only spaces and line breaks is refused.","test":["node","--test","--test-name-pattern","direction idea blank","test/direction.test.ts"],"mutation":{"file":"src/direction.ts","intent":"Accept an idea that is blank.","find":"v.trim() === ''","replace":"v.trim() === 'x'"},"status":"passed","evidence":"2026-12-04T15:59:57.345Z test 120 ms, changed run exit 1"},
  {"id":"idea-cap","task":"t1","claim":"An idea is at most 300 characters, line breaks counted.","test":["node","--test","--test-name-pattern","direction idea cap","test/direction.test.ts"],"mutation":{"file":"src/direction.ts","intent":"Let an idea be longer than 300 characters.","find":"else if (v.length > max)","replace":"else if (v.length > max + 1000)"},"status":"passed","evidence":"2026-12-04T15:59:57.606Z test 130 ms, changed run exit 1"},
  {"id":"other-one-line","task":"t1","claim":"Every direction text except idea is refused when it holds a line break.","test":["node","--test","--test-name-pattern","direction one line","test/direction.test.ts"],"mutation":{"file":"src/direction.ts","intent":"Let every text hold a line break, not only the idea.","find":"!lines && /[\\r\\n]/.test(v)","replace":"false && /[\\r\\n]/.test(v)"},"status":"passed","evidence":"2026-12-04T15:59:57.863Z test 135 ms, changed run exit 1"},
  {"id":"shape-except-idea","task":"t1","claim":"DIRECTION_SHAPE says that every text except idea is one line.","test":["node","--test","--test-name-pattern","direction idea shape","test/direction.test.ts"],"mutation":{"file":"src/direction.ts","intent":"Say again in the last line of the shape that every text is one line, the idea too.","find":"Every text except idea is one line and in English","replace":"Every text is one line, in English except idea"},"status":"passed","evidence":"2026-12-04T15:59:58.199Z test 122 ms, changed run exit 1"},
  {"id":"idea-text-lines","task":"t1","claim":"The plain text prints a multi-line idea as indented lines under Your idea:.","test":["node","--test","--test-name-pattern","direction idea text","test/direction.test.ts"],"mutation":{"file":"src/direction.ts","intent":"Print a multi-line idea in the one quoted line, as a one-line idea prints.","find":"if (d.idea !== undefined && /[\\r\\n]/.test(d.idea)) {","replace":"if (false) {"},"status":"passed","evidence":"2026-12-04T15:59:58.451Z test 127 ms, changed run exit 1"},
  {"id":"glance-idea-lines","task":"t2","claim":"The idea quote of the direction card shows at most 4 lines of the idea and then an ellipsis.","test":["node","--test","--test-name-pattern","glance idea lines","test/board.test.ts"],"mutation":{"file":"src/board.ts","intent":"Show every line of the idea instead of at most 4.","find":"i < 4; i++","replace":"i < 9; i++"},"status":"passed","evidence":"2026-12-04T15:59:58.761Z test 153 ms, changed run exit 1"},
  {"id":"glance-idea-cut","task":"t2","claim":"Each shown line of the idea is cut at 120 characters.","test":["node","--test","--test-name-pattern","glance idea cut","test/board.test.ts"],"mutation":{"file":"src/board.ts","intent":"Leave a shown line of the idea uncut, however long it is.","find":"if (text.length <= 120) return text;","replace":"if (text.length <= 1200) return text;"},"status":"passed","evidence":"2026-12-04T15:59:59.069Z test 152 ms, changed run exit 1"},
  {"id":"glance-idea-css","task":"t2","claim":"The idea quote keeps its line breaks on the page through white-space pre-line.","test":["node","--test","--test-name-pattern","glance idea css","test/board.test.ts"],"mutation":{"file":"src/board.ts","intent":"Drop white-space: pre-line from the .dir-idea CSS line.","find":"padding-left: 10px; white-space: pre-line; margin: 0; }","replace":"padding-left: 10px; margin: 0; }"},"status":"passed","evidence":"2026-12-04T15:59:59.381Z test 148 ms, changed run exit 1"},
  {"id":"glance-idea-artboard","task":"t2","claim":"The idea quote of the Board artboard keeps line breaks, like the page.","test":["node","--test","--test-name-pattern","glance idea artboard","test/board.test.ts"],"mutation":{"file":"design/project/Board.dc.html","intent":"Drop white-space: pre-line from the idea quote of the artboard.","find":"padding-left: 10px; white-space: pre-line; margin: 0\">Your idea","replace":"padding-left: 10px; margin: 0\">Your idea"},"status":"passed","evidence":"2026-12-04T15:59:59.692Z test 149 ms, changed run exit 1"}
]
```

`find` and `replace` start empty. The builder picks the one line that does each intent, tries its pins with the pins command, and hands them in with its reply.

## Review and hand over

The reviewer gets the records and the diff, and answers:

- Does each test really test its claim, and does each pin match its intent and change behaviour?
- **Check.** Does only `idea` take a line break, a lone `\r` included? Does every other text still give `<path> must be one line`? Is a blank idea still refused, and is the cap still 300?
- **Shape.** Do the two changed lines of `DIRECTION_SHAPE` match the plan word for word, with 13 lines in all?
- **Terminal.** Does a one-line idea still print as `Your idea: "<idea>"`? Does a multi-line idea print with no empty line inside the head, split on a lone `\r` too?
- **Board.** Does a one-line idea give the same quote as before? Do the existing tests named `glance direction ...` pass unchanged? Is `cutIdea` in `waitRow` untouched, and is there no `innerHTML`?
- **Pins.** Does every pinned text of an older plan still stand exactly once, so that `test/plans-record.test.ts` passes?
- **Look.** Do the `.dir-idea` rule and the idea quote of the artboard both hold `white-space: pre-line`?
- **Left alone.** Are `goalsOf`, `MAX_IDEA`, the board textarea, `src/intake.ts` and `src/cmd/plan.ts` unchanged?
- Does `npm test` pass?

Hand over: the plan file and git are the whole state.

**The owner's check.**

1. Run `node bin/selfwind.ts plan --show test/fixtures/direction-lines.json`. The idea prints as four indented lines under `Your idea:`.
2. With the daemon running, type an idea over several lines in + New goal. The direction comes after one session, and its card shows `Your idea:` with your line breaks.
3. Publish the changed `design/project/Board.dc.html` to the canvas, as the design file says.

**Left out on purpose:**

- The waiting list still shows each idea on one line, because that row is laid out as a single line.
- When the direction has no idea of its own, the card falls back to the raw idea as before, `Image:` lines included.
