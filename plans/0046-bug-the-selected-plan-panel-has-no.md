# Bug: the selected plan panel has no spacing

## Goal

When a card is selected on the board, the Selected plan panel shows its parts with no space between them: the repo path and plan id, the state, the four metric boxes, the line `plans/<id>.md on selfwind/<id>`, the checkpoint list and the plan text. The cause is in `src/board.ts`. The `.plan` rule at line 300 gives the panel `display: flex; flex-direction: column; gap: 12px`. The selected plan is not a direct child of `.plan`, though. The script puts the HTML from `src/boardplan.ts` into `<div id="plan-body">` (lines 441 and 710). That div has no CSS rule, so it is a plain block, and the 12px gap reaches only the label, the Close button and the div as a whole. Nothing inside the div gets any space. The fix adds one rule, `#plan-body { display: flex; flex-direction: column; gap: 12px; }`, to the board's CSS. Then the parts are spaced like the other panels of the board and like the Selected plan panel in `design/project/Board.dc.html`, which already shows its parts as direct children of a flex column with a 12px gap.

## Read first

- `src/board.ts`: the `CSS` list (lines 270–362), with `.plan` at line 300; the script lines that fill `planBody` (lines 432–454); the page markup with `<div id="plan-body">` (line 710).
- `src/boardplan.ts`: lines 140–200, the parts the daemon returns for a selected plan (`.plan-title`, `.plan-meta`, `.numbers`, `.from`, `.checkpoints`, `.md`).
- `test/board.test.ts`: the test `board panel` (lines 596–636), which shows how board CSS is checked: each rule is one line of `pageHtml('tok')`, and that exact line appears once.
- `design/project/Board.dc.html`: lines 186–196, the Selected plan artboard, a flex column with `gap: 12px` whose parts are its direct children.

Pinned lines: none. The fix adds a new CSS line and changes no line that an older criterion pins.

## Tasks

```json
[
  {"id":"t1","checkpoint":"c1","title":"Space the parts of the selected plan with a 12px flex column gap","owns":["test/boardplanspacing.test.ts","src/board.ts","design/project/Board.dc.html"],"waits":[],"why":""}
]
```

### t1

Read first: `DESIGN.md`, `design/project/Board.dc.html`

- Add the new test file `test/boardplanspacing.test.ts` with one test named `board plan body spacing`. It imports `pageHtml` from `../src/board.ts` and splits `pageHtml('tok')` on `\n`. It asserts that:
  - the line `#plan-body { display: flex; flex-direction: column; gap: 12px; }` appears exactly once;
  - exactly one line of the page starts with `#plan-body`, so no other rule styles the body;
  - the page still holds `<div id="plan-body">`, so the rule's selector matches the element that holds the parts;
  - the `.plan` line from `src/board.ts` line 300 still appears exactly once, unchanged, so the panel keeps its own 12px gap.
  On the current main this test fails because no `#plan-body` rule exists.
- In `src/board.ts`, add the line `'#plan-body { display: flex; flex-direction: column; gap: 12px; }',` to the `CSS` list, right after the `#plan-close` line (line 304). Change nothing else.
- `design/project/Board.dc.html` already shows the Selected plan parts as direct children of a flex column with `gap: 12px` (lines 186–196), so the artboard already matches the fixed code and stays as it is.

## Checkpoints

```json
[
  {"id":"c1","title":"The selected plan panel spaces its parts","delivers":"With a card selected, the board shows the repo path and plan id, the state, the metric boxes, the plans/<id>.md line, the checkpoint list and the plan text 12px apart, like the other panels.","use":["node","--test","--test-name-pattern","board plan body spacing","test/boardplanspacing.test.ts"],"status":"done","commit":"164773a5f3adde3966306ddf8f403f1b86ddb90e","evidence":"2026-12-03T17:08:20.208Z: 1 of 1 criteria proved. Tokens 367225, wall clock 69 s, human touches 0. Levels: t1 haiku/high, reviewer sonnet/medium."}
]
```

## How it runs

One checkpoint, one task. The builder of `t1` writes the failing test first, sees it fail on main, then adds the CSS line and sees the test pass. The driver runs the full suite with `node --test "test/*.test.ts"` to make sure `board panel` and the other board tests still pass. It then runs the criterion with its mutation and commits. To see the fix by hand, start the daemon with `node bin/selfwind.ts daemon`, open http://127.0.0.1:4747/ and select a card: its parts sit 12px apart.

## The proof

```json
[
  {"id":"reproduce","task":"t1","claim":"The element that holds the selected plan's parts is a flex column with a 12px gap.","test":["node","--test","--test-name-pattern","board plan body spacing","test/boardplanspacing.test.ts"],"mutation":{"file":"src/board.ts","intent":"Change gap: 12px to gap: 0 in the #plan-body rule, which takes the spacing away again.","find":"#plan-body { display: flex; flex-direction: column; gap: 12px; }","replace":"#plan-body { display: flex; flex-direction: column; gap: 0; }"},"status":"passed","evidence":"2026-12-03T17:08:16.743Z test 145 ms, changed run exit 1"}
]
```

## Review and hand over

- Check the diff: `src/board.ts` gains exactly one CSS line, the new test file holds one test, and `design/project/Board.dc.html` is unchanged.
- With the mutation applied, `board plan body spacing` fails. Without it, the test passes, and so does the full suite.
- Hand over with a short note to the owner: the cause was that `#plan-body` had no layout rule, and the board now spaces the selected plan's parts 12px apart.
