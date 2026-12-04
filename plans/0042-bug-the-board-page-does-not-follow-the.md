# Bug: the board page does not follow the agreed Night shift prototype

## Goal

The board at `http://127.0.0.1:4747/` does not look like the Night shift prototype the owner approved. These are the five faults the owner saw on 2026-12-03 at commit a4544b1:

1. **No space between the parts.** The fragment that `/events` pushes puts the status line, the repo links, the seats panel and the lanes straight into `main#board`. In `src/board.ts`, `pageHtml` gives `main#board` no layout, so the 24px gap of `.wrap` never reaches those parts.
2. **The seats panel is in the wrong place.** It shows as large cards above the lanes. The prototype has the lanes first. Under them is one row: the selected plan panel, wide, with a small seats panel beside it (name, week percentage, thin bar). The two stack on a phone.
3. **The status line is a wide bar.** `boardHtml` writes the whole builder line into a wide `header.top` bar. The prototype has a small pill in one header row: the brand, then the pill ("daemon running" with a green dot), then the + New goal button.
4. **Bug cards are titled only "Bug".** `titleOf` cuts a goal at its first `: `. A goal that starts with `Bug: ` therefore gets the title `Bug`.
5. **A plan on the line shows in Ready.** `cardsOf` copies the state from `statusOf`. That state is `Building` only once the plan has a branch. A plan the planner is working on has no branch yet, so it shows in Ready, Building counts 0, and the card still says "on the line now".

The fix comes in two checkpoints:

- **c1 fixes the five faults.** It brings the layout, the header row with the pill, the compact seats panel beside the selected plan, the bug titles and the Building lane.
- **c2 fixes the other differences** found by comparing the page with the prototype part by part: the cards, the buttons, the repo tabs, the lane heads, the plan numbers and the New goal panel.

What this plan leaves alone, and why, is listed under Review and hand over.

## Read first

A builder reads Goal, Read first, How it runs and its own task. Nothing else. Builders cannot see the prototype. Every value they need is in the task sections.

- `src/board.ts`, all of it. Its parts:
  - the types: `Card`, `BoardData`, `Lane`, `LANES`
  - the data functions: `titleOf`, `progressOf`, `cardsOf`, `boardData`
  - the seat rows: `fiveText`, `readingBody`, `seatRow`, `seatsHtml`
  - the cards and the fragment: `answerControls`, `cardHtml`, `boardHtml`
  - the page: `CSS`, `SCRIPT`, `pageHtml`
- `src/status.ts`: `statusOne`. A plan is `Building` only when its branch `selfwind/<id>` exists.
- `src/priority.ts`: `markOf`, `markText`. `markText` gives `bug, high`, `bug`, `high` or `''`. Do not change it, because `selfwind status` prints it too.
- `src/readings.ts`: `age`, `clock`. `src/boardseats.ts`: `SeatsView`, `SeatLine`.
- `test/board.test.ts`, all of it:
  - the helpers `makeRepo`, `planOf`, `card`, `data`, `boardRig`, `fakeNode`, `domNode`, `within`, `fakeEvent`, `settle`, `intakeRec`
  - the tests `board lanes`, `board empty`, `board title`, `board panel`, `board select`, `board new goal`, `board intake text`, `board seats rows`, `board seats data`, `priority board`
- `test/daemon-cmd.test.ts`: the test `board seats entry`. It compares the fragment with `selfwind seats`.
- The prototype values used everywhere:
  - colours: ground `#1D1A3A`, card `#2C2856`, text `#FFF8EE`, muted `#CFC8E8`, coral `#FF8A65`, sky `#7FD8FF`, yellow `#FFD166`, green `#7BE495`, deep shadow `#0E0C24`
  - panels: border `3px solid var(--text)`, radius `12px`, padding `18px`, `display: flex; flex-direction: column; gap: 12px`
  - cards: radius `10px`
- Every CSS rule named in a task is one line of `CSS`, written exactly as given. The `board look one` and `board look two` tests split `pageHtml('tok')` on `\n` and look for these lines.

### Pinned lines

Older criteria pin these lines of `src/board.ts`. Each one stays in the file exactly once, text for text, unless it is marked replaced:

- `export const LANES: readonly Lane[] = ['Needs answer', 'Ready', 'Building'];` (0033 board-lanes)
- `<span class="rec">Recommendation:</span> ${escapeHtml(q.recommendation)}` (0033 board-questions). **Replaced by t2.**
- `const cards = chosen === undefined ? data.cards` (0033 board-filter)
- `const empty = lane === 'Needs answer' && shown.length === 0 ?` (0033 board-empty)
- `if (existsSync(goalPath)) {` (0033 board-title)
- `filter((c) => c.status === 'done')` (0033 board-progress)
- `:focus-visible { outline: 3px solid var(--yellow); outline-offset: 2px; }` (0033 board-page)
- `endpointName(home, 'worker')` (0033 board-quiet)
- `<button type="button" class="follow" data-act="follow">Follow advice</button>` (0034 board-controls)
- `'X-Selfwind-Token': token` (0034 board-script)
- `<p class="actions"><button type="button" id="new-goal" class="follow">+ New goal</button></p>` (0035 board-new-goal). **Replaced by t1.**
- `{ id: rec.id, correction: area.value }` (0035 board-intake-script)
- `setTimeout(intakes, 5000)` (0035 board-intake-poll)
- `pre.textContent = plain(rec.direction);` (0035 board-intake-text)
- ` tabindex="0">${parts.join('')}` (0036 board-panel)
- `if (e.key === 'Enter' && e.target.closest('article.card') === e.target) {` (0036 board-select)
- `const fill = p > 80 ? 'fill-coral' : 'fill-sky';` (0037 board-seats-rows)
- `seats: seatsData(home, repos.map((r) => r.path), now) };` (0037 board-seats-data)
- `if (data.seats !== undefined) out.push(seatsHtml(data.seats));` (0037 board-seats-entry). The line moves; its text stays.
- `if (card.mark !== undefined && card.mark !== '') parts.push(` (0039 priority-board). **Replaced by t2.**

The tests of these older criteria may be changed to the new look. Each must still pass, and must still fail under its old mutation:

- `board lanes` still checks the order of the lanes.
- `board empty` still checks that the Needs answer lane alone says `Nothing waits for you.`.
- `board seats rows` still checks coral above 80 and sky at 80.
- `board seats data` still checks the 60% reading.
- `board controls` still checks the Follow advice button.
- `board page` still checks the focus outline.
- `board select` still checks Enter.
- `board panel` still checks `tabindex`.

## Tasks

```json
[
  {"id":"t1","checkpoint":"c1","title":"The five faults: layout and gap, header row with the daemon pill, plan and seats side by side under the lanes, bug titles, a plan on the line in Building","owns":["src/board.ts","test/board.test.ts","test/daemon-cmd.test.ts","plans/0035-board-part-3-of-5-new-goal-from-the-page.md"],"waits":[],"why":"The bug: the page's parts get no layout, the seats stand above the lanes, the status is a wide bar, bug cards read Bug and a plan being planned shows in Ready."},
  {"id":"t2","checkpoint":"c2","title":"The other differences from the prototype: card chips and advice, buttons, tabs, lane heads, plan numbers, New goal panel","owns":["src/board.ts","test/board.test.ts","plans/0033-board-part-1-of-5-the-page-read-only.md","plans/0039-bugs-first-in-the-queue-owner-decided.md"],"waits":[],"why":"The owner asked to compare the page with the prototype part by part and fix every other difference."}
]
```

### t1

**First, the test that shows the bug.** Add `test('board gap', ...)` to `test/board.test.ts`. It splits `pageHtml('tok')` on `\n` and asserts that each of these lines is there exactly once:

- `.view { display: flex; flex-wrap: wrap; gap: 24px 22px; align-items: stretch; }`
- `#board { display: contents; }`
- `#board > * { flex: 1 1 100%; min-width: 0; }`
- `#board > .seats { flex: 1 1 300px; order: 2; }`

It also asserts that the line starting with `.plan {` contains `flex: 999 1 520px; order: 1;`. This test fails on main.

**The fix, in `CSS` of `src/board.ts`:**

- Add the four lines above.
- Remove the lines `.view { display: grid; ...`, `.view:has(> .plan:not([hidden])) ...` and `@media (max-width: 900px) ...`.
- Replace `.plan { ... }` with:
  `.plan { flex: 999 1 520px; order: 1; min-width: 0; background: var(--card); border: 3px solid var(--text); border-radius: 12px; padding: 18px; box-shadow: 6px 6px 0 #0E0C24; display: flex; flex-direction: column; gap: 12px; max-height: 80vh; overflow-y: auto; overflow-wrap: anywhere; }`

With `display: contents`, the parts of the fragment become flex items of `.view`. They are full rows 24px apart. The plan panel (`order: 1`) and the seats panel (`order: 2`) share the row under the lanes, and wrap to two rows below about 842px.

**Seats after the lanes.** In `boardHtml`, move the line `if (data.seats !== undefined) out.push(seatsHtml(data.seats));` to after `out.push(`<div class="lanes">...`)`. Keep its text.

**The header row with the pill (fault 3).**

In `boardHtml`, the `builder` text line and the `header.top` line go. The fragment now starts with this line:
`<p data-pill hidden>daemon running · build 1/1</p>`.
It says `build 0/1` when `data.builder === null`, and `build 1/1` otherwise. `BoardData` and `boardData` do not change.

In `pageHtml`:

- The lines `<h1 class="brand">selfwind</h1>` and `<p class="actions">...` are replaced by these four lines:
  - `<header class="top">`
  - `<h1 class="brand">selfwind</h1>`
  - `<div class="top-side"><span id="pill" class="pill"><span class="dot"></span><span id="pill-text">daemon running</span></span><button type="button" id="new-goal" class="new-goal">+ New goal</button></div>`
  - `</header>`
- The button keeps `id="new-goal"`, so the script's listener still works.

In `CSS`:

- Replace `.top { ... }` with `.top { display: flex; align-items: center; justify-content: space-between; gap: 16px; flex-wrap: wrap; }`.
- Remove `.actions { margin: 0; }`.
- Add:
  - `.top-side { display: flex; gap: 10px; flex-wrap: wrap; align-items: center; }`
  - `.pill { font-family: 'IBM Plex Mono', ui-monospace, Consolas, monospace; font-size: 12px; background: var(--card); border: 3px solid var(--text); border-radius: 10px; padding: 8px 12px; display: flex; gap: 8px; align-items: center; }`
  - `.pill[data-off] .dot { background: var(--coral); }`
  - `.new-goal { font-family: 'Rubik', system-ui, sans-serif; font-weight: 800; font-size: 13px; background: var(--yellow); color: var(--ground); border: 3px solid var(--text); border-radius: 10px; padding: 9px 14px; min-height: 40px; cursor: pointer; box-shadow: 4px 4px 0 var(--coral); }`

In `SCRIPT`:

- Add `var pill = document.getElementById('pill');` and `var pillText = document.getElementById('pill-text');`.
- `paint(html)` sets `board.innerHTML`, then calls `showPill()`, then `mark()`.
- `showPill()` does this: `var p = board.querySelector('[data-pill]'); if (p === null) return; pillText.textContent = p.textContent; pill.removeAttribute('data-off');`.
- `events.onerror` also sets `pillText.textContent = 'daemon not reachable'` and `pill.setAttribute('data-off', '')`.

**The selected plan panel (fault 2).** The panel is always shown. In `pageHtml`, the aside line becomes:
`<aside id="plan" class="plan" aria-label="Plan"><p class="plan-label">Selected plan</p><button type="button" id="plan-close" class="reply" data-act="close" hidden>Close</button><div id="plan-body">Pick a card to see its plan here.</div></aside>`

In `SCRIPT`:

- Add `var planClose = document.getElementById('plan-close');` and `var PICK = 'Pick a card to see its plan here.';`.
- `select(card)` also sets `planClose.hidden = false`.
- `closePanel()` no longer hides the panel. It unrings the card, sets `chosen` and `pick` to null, sets `planClose.hidden = true`, and sets `planBody.textContent = PICK;`.

In `CSS`:

- Add `.plan-label { font-family: 'IBM Plex Mono', ui-monospace, Consolas, monospace; font-size: 11px; color: var(--muted); margin: 0; }`.
- Add `#plan-close { align-self: flex-start; }`.
- In `.plan-meta`, change `font-size: 12px` to `font-size: 11px`.

**The compact seats panel (fault 2).**

`seatsHtml` gives this when the seats are read:
`<section class="seats" aria-label="Seats"><h2 class="seats-title">Seats</h2>` + the rows + `<p class="seats-note">Logging a seat in from here comes later. The board keeps the seat's name, never its token.</p></section>`

When the seats cannot be read, it gives:
`<section class="seats" aria-label="Seats"><h2 class="seats-title">Seats</h2><p class="problem">cannot read the seats: ESCAPED</p></section>`

A row is:
`<div class="seat" data-seat="NAME" title="DETAIL"><p class="seat-line"><span class="seat-name">NAME</span><span class="seat-week">WEEK</span></p>BAR LIMIT</div>`

NAME and DETAIL are escaped. WEEK, BAR and DETAIL depend on the reading:

| Reading | WEEK | BAR | DETAIL |
|---|---|---|---|
| No reading | `not read yet` | none | `12,345 tokens by Selfwind in the last 5 h` (the tokens in `en-US` form) |
| `seven_day` is null | `week -` | none | `fiveText(...) · read AGE` |
| Week window already reset | `week reset since` | none | `fiveText(...) · read AGE` |
| Live week window | `week P%` | the thin bar | `week resets CLOCK · fiveText(...) · read AGE` |

The thin bar is:
`<div class="bar bar-thin" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="P"><span class="FILL" style="width: MIN(100,P)%"></span></div>`

FILL comes from the pinned fill line, which stays as it is. LIMIT stays `<p class="seat-limited">limited until CLOCK</p>`, or nothing. `readingBody` may be reshaped or replaced.

In `CSS`:

- Remove `.head-seats`, `.seat-list`, the old `.seat`, `.seat-name`, `.seat-week, .seat-meta`, `.seat-meta` and `.pct`.
- Add:
  - `.seats { background: var(--card); border: 3px solid var(--text); border-radius: 12px; box-shadow: 6px 6px 0 #0E0C24; padding: 18px; display: flex; flex-direction: column; gap: 12px; }`
  - `.seats-title { font-size: 18px; font-weight: 800; margin: 0; }`
  - `.seat { display: flex; flex-direction: column; gap: 5px; }`
  - `.seat-line { display: flex; justify-content: space-between; gap: 8px; font-family: 'IBM Plex Mono', ui-monospace, Consolas, monospace; font-size: 12px; margin: 0; }`
  - `.seat-week { color: var(--muted); }`
  - `.bar-thin { height: 10px; border-width: 2px; }`. It goes after the `.bar` line.
  - `.seats-note { font-size: 12px; color: var(--muted); line-height: 1.4; margin: 0; }`

**Bug titles (fault 4).** Add a helper that turns a text starting with `Bug: ` into the rest of the text with its first character upper-cased. Any other text is returned as it is. `titleOf` applies it in two places:

- to the plan title, after `.replace(/^Plan \S+: /, '')`
- to the goal text, after the whitespace is collapsed and before the cut at `: ` or `. `

For example, `# Bug: a` gives `A`, and a goal `Bug: board cards show only Bug. More` gives `Board cards show only Bug`. The pinned line `if (existsSync(goalPath)) {` stays.

**A plan on the line is in Building (fault 5).** In `cardsOf`, compute `now` first. The card's state is `'Building'` when `now` is true and `p.state` is `'Ready'`. Otherwise it is `p.state`. `progress` follows the card's state.

**Tests.**

- `board gap`: as above.
- `board look one`: splits `pageHtml('tok')` on `\n` and asserts that each of these lines of this task is there exactly once, text for text: `.top { ... }`, `.top-side { ... }`, `.pill { ... }`, `.pill[data-off] .dot { background: var(--coral); }`, `.new-goal { ... }`, `.plan-label { ... }`, `#plan-close { align-self: flex-start; }`, `.seats { ... }`, `.seats-title { ... }`, `.seat { ... }`, `.seat-line { ... }`, `.seat-week { color: var(--muted); }`, `.bar-thin { height: 10px; border-width: 2px; }` and `.seats-note { ... }`, each as written above. It also asserts that the `.bar-thin` line comes after the line starting with `.bar {`, that the line starting with `.plan-meta {` contains `font-size: 11px`, and that no line is `.actions { margin: 0; }`.
- `board title`: add these cases:
  - `# Bug: the cause` gives `The cause`.
  - A goal `Bug: cards read Bug: only. Then more` gives `Cards read Bug`.
- `board now building`: a temp repo from `makeRepo`.
  - A Ready plan named by the builder line `${root} 0001-a pid 5` becomes a `Building` card with `now` true.
  - With builder `null`, the same plan stays `Ready`.
  - A `Needs answer` plan named by the builder stays `Needs answer`.
  - `boardHtml` shows the card in the Building lane with count 1, and Ready with count 0.
- `board pill text`: the fragment starts with `<p data-pill hidden>daemon running · build 1/1</p>` for a builder line and for `''`, and with `build 0/1</p>` for `null`. It holds no `<header`.
- `board pill script`: in `boardRig`, add `pill`, `pill-text` and `plan-close` (fake nodes) to `elements`. Let `board.querySelector('[data-pill]')` return a settable node.
  - A push whose pill node holds `daemon running · build 1/1` sets `pillText.textContent` to that text and removes `data-off`.
  - `onerror` sets `daemon not reachable` and `data-off`.
- `board below`:
  - The page holds the new aside line.
  - The rig: after a select, `planClose.hidden` is false. After Close, `panel.hidden` is false, `planBody.textContent` is the PICK line and `planClose.hidden` is true.
  - A push with no matching card does the same.
  - In the fragment with seats, `<section class="seats"` comes after `<div class="lanes">`.
- `board seats compact`, with the data of `board seats rows`:
  - The whole alpha row as one exact string, including `title="week resets … · 5h 10% (resets …) · read …"`, escaped.
  - The whole zeta row as one exact string: `<div class="seat" data-seat="zeta" title="` + escaped `5h - · read ${age(fresh, now)}` + `"><p class="seat-line"><span class="seat-name">zeta</span><span class="seat-week">week -</span></p></div>`.
  - The whole eps row and the whole kappa row as exact strings, each: `<div class="seat" data-seat="NAME" title="` + escaped `5h reset since · read ${age(fresh, now)}` + `"><p class="seat-line"><span class="seat-name">NAME</span><span class="seat-week">week reset since</span></p></div>`.
  - The section starts with `<section class="seats" aria-label="Seats"><h2 class="seats-title">Seats</h2><div class="seat" data-seat="alpha"` and ends with the note and `</section>`.
- Update the older tests to the new markup and CSS: `board lanes`, `board page`, `board panel`, `board select`, `board new goal`, `board seats rows`, `board seats data`, `board script`. Keep what the pinned criteria need, as listed in Read first.
- `test/daemon-cmd.test.ts`, test `board seats entry`: assert `week ${P}%` and `escapeHtml(`week resets ${R}`)` in place of the `pct` line. Keep the other asserts.

**Plan 0035.** Add `## Replaced` as the last section of `plans/0035-board-part-3-of-5-new-goal-from-the-page.md`, with:
`- board-new-goal, replaced by 0042-bug-the-board-page-does-not-follow-the: The + New goal button sits in the header row after the daemon pill, as <button type="button" id="new-goal" class="new-goal">+ New goal</button>, yellow with a coral shadow.`

### t2

**Card meta row.**

`cardHtml` writes:
`<p class="meta"><span class="chip chip-N">REPO</span> <span class="id">ID</span>MARK</p>`

MARK is empty when `card.mark` is undefined or `''`. Otherwise it is:
` <span class="chip chip-bug">TEXT</span>`
TEXT is the mark escaped, with `, ` replaced by ` · `. So `bug, high` becomes `bug · high`. The separate `<p class="mark">` goes away, and so does the `.mark` CSS line.

Add `.chip-bug { background: var(--coral); }` to `CSS`.

**Questions.** A question is written as:
`<dt>QUESTION</dt><dd><span class="rec">Advice:</span> RECOMMENDATION</dd>`
followed by `answerControls(q.id)`, which does not change. Both texts are escaped. The question id no longer shows. It stays in `data-question`.

**Lanes.**

- The count of the Building head reads `1 at a time · N`. The other heads read `N`.
- `.head` gains `align-items: center; gap: 8px;`.
- In `.count`, change `font-size: 14px` to `font-size: 12px`.

**Card text.**

- Replace `.note, dd { color: var(--muted); }` with `.note { font-family: 'IBM Plex Mono', ui-monospace, Consolas, monospace; font-size: 12px; color: var(--muted); margin: 0; }`.
- `dt` becomes `dt { font-size: 14px; line-height: 1.4; }`.
- `dd` becomes `dd { font-size: 13px; line-height: 1.4; color: var(--muted); margin: 0; }`.

**Selected card.** `.card[aria-current="true"] { border-color: var(--yellow); }` replaces the outline rule.

**Current repo tab.** `.repos a[aria-current="page"] { background: var(--text); color: var(--ground); }`.

**Buttons.** These replace the `.follow`, `.reply, .send` and `.send` rules:

- Primary: `.follow, .send { font-family: 'Rubik', system-ui, sans-serif; font-weight: 800; font-size: 13px; background: var(--yellow); color: var(--ground); border: 3px solid var(--text); border-radius: 10px; padding: 9px 14px; min-height: 40px; cursor: pointer; }`
- Secondary: `.reply { font-family: 'Rubik', system-ui, sans-serif; font-weight: 600; font-size: 13px; background: transparent; color: var(--text); border: 3px solid var(--text); border-radius: 10px; padding: 9px 14px; min-height: 40px; cursor: pointer; }`

**Plan numbers.** These style the boxes that `src/boardplan.ts` writes:

- `.numbers { display: grid; grid-template-columns: repeat(auto-fit, minmax(110px, 1fr)); gap: 10px; margin: 0; }`
- `.num { border: 3px solid var(--text); border-radius: 10px; padding: 10px; display: flex; flex-direction: column; gap: 2px; }`
- `.num dt { font-size: 11px; color: var(--muted); text-transform: uppercase; letter-spacing: 0.06em; }`
- `.num dd { font-family: 'IBM Plex Mono', ui-monospace, Consolas, monospace; font-size: 18px; font-weight: 600; color: var(--text); margin: 0; }`

**New goal panel.**

- `.intake` becomes `.intake { background: var(--card); border: 3px solid var(--text); border-radius: 12px; padding: 18px; box-shadow: 6px 6px 0 var(--yellow); display: flex; flex-direction: column; gap: 12px; }`.
- The form starts with `<h2 class="panel-title">New goal</h2><label class="hint" for="intake-idea">Your idea or the bug, in a few words.</label>`.
- The textarea becomes `<textarea id="intake-idea" name="idea" rows="4"></textarea>`.
- Add these to `CSS`:
  - `.panel-title { font-size: 18px; font-weight: 800; margin: 0; }`
  - `.hint { font-size: 13px; color: var(--muted); }`
  - `#intake textarea { font-size: 15px; padding: 10px; resize: vertical; }`

**Intake record.**

- In `recordOf`, the first child becomes `el('span', 'chip chip-0', nameOf(rec.repo))`, followed by `el('p', 'intake-idea', plain(rec.idea))`.
- `.direction` becomes `.direction { font-family: 'Rubik', system-ui, sans-serif; font-size: 14px; line-height: 1.5; color: var(--muted); white-space: pre-line; max-width: 72ch; margin: 0; }`.
- Add `.intake-idea { font-size: 18px; font-weight: 800; line-height: 1.25; margin: 0; }` and `.intake .chip { align-self: flex-start; }`.
- The pinned script lines stay.

**Tests.**

- `board questions`: `<dt>q1: &lt;b&gt;&amp;&quot;&#39;</dt>` becomes `<dt>&lt;b&gt;&amp;&quot;&#39;</dt>`, and `Recommendation:` becomes `Advice:`.
- `board card chips`:
  - A card with mark `bug, high` has `<span class="id">ID</span> <span class="chip chip-bug">bug · high</span></p>`.
  - A mark `<b>` is escaped.
  - Mark `''` and undefined give the same HTML, with no `chip-bug`.
- `board building head`: Building's count is `1 at a time · 2` for two Building cards, and Ready's is a bare number.
- `board look two`: splits `pageHtml('tok')` on `\n` and asserts that each of these lines of this task is there exactly once, text for text, as written above: `.chip-bug { ... }`, `.note { ... }`, `dt { ... }`, `dd { ... }`, `.card[aria-current="true"] { ... }`, `.repos a[aria-current="page"] { ... }`, `.follow, .send { ... }`, `.reply { ... }`, `.numbers { ... }`, `.num { ... }`, `.num dt { ... }`, `.num dd { ... }`, `.intake { ... }`, `.panel-title { ... }`, `.hint { ... }`, `#intake textarea { ... }`, `.direction { ... }`, `.intake-idea { ... }` and `.intake .chip { ... }`. It also asserts that the line starting with `.head {` contains `align-items: center; gap: 8px;`, that the line starting with `.count {` contains `font-size: 12px`, and that no line starts with `.mark {` or `.note, dd {`.
- `board new goal`: besides the update to the new markup and CSS, assert that the page holds `<form id="intake-form" hidden><h2 class="panel-title">New goal</h2><label class="hint" for="intake-idea">Your idea or the bug, in a few words.</label>` and `<textarea id="intake-idea" name="idea" rows="4"></textarea>`, and that the label comes before the textarea. The old `.intake` and `.direction` asserts become the new values.
- `board intake text`: give the record `b2` the idea `hostile` as well. Assert that the record of `b2` has as its first child a `span` with class `chip chip-0` and text `<i>r</i>`, and as its second child a `p` with class `intake-idea` and text `hostile`, set as text (its `innerHTML` stays `''`). Keep the other asserts.
- `board lanes`: Building's count becomes `<span class="count">1 at a time · 1</span>`. Needs answer and Ready keep `<span class="count">1</span>`. Keep the check of the lane order.
- `board empty`: the Building head becomes `<h2 class="head head-building"><span>Building</span> <span class="count">1 at a time · 0</span></h2>`. Ready keeps `0`. Keep the checks of `Nothing waits for you.`.
- Update `board controls`, `board panel`, `board intake script` and `priority board` to the new markup and CSS. Keep the old asserts the pinned criteria need.

**Older plans.**

- Add to the existing `## Replaced` section of `plans/0033-board-part-1-of-5-the-page-read-only.md`:
  `- board-questions, replaced by 0042-bug-the-board-page-does-not-follow-the: A Needs answer card shows each open question without its id and its recommendation after a yellow Advice:, both escaped.`
- Add `## Replaced` as the last section of `plans/0039-bugs-first-in-the-queue-owner-decided.md`, with:
  `- priority-board, replaced by 0042-bug-the-board-page-does-not-follow-the: A board card shows the bug mark and the priority as a coral chip after the id in its meta row, with · in place of the comma.`

## Checkpoints

```json
[
  {"id":"c1","title":"The board's parts get their space, the header pill, the plan and seats under the lanes, bug titles and a plan on the line in Building","delivers":"The board shows a header row with brand, a daemon pill with a green dot and + New goal, then the repo links and the three lanes 24px apart, then the selected plan panel and a compact seats panel side by side that stack on a phone; bug cards are titled with the sentence after Bug:, and a plan on the line is counted and shown in Building.","use":["node","--test","--test-name-pattern","board seats entry","test/daemon-cmd.test.ts"],"status":"done","commit":"fef8052b9dea9f077fccaae96be91a8676f3d972","evidence":"2026-12-03T13:07:49.367Z: 9 of 9 criteria proved. Tokens 5050201, wall clock 927 s, human touches 0. Levels: t1 haiku/high, reviewer sonnet/medium."},
  {"id":"c2","title":"Cards, buttons, tabs, heads, plan numbers and New goal panel as the prototype","delivers":"Cards carry the repo chip, id and a coral bug chip with a bold title, questions read with Advice:, buttons, tabs, lane heads, the plan numbers and the New goal panel take the prototype's look.","use":["node","--test","--test-name-pattern","board entry","test/daemon-cmd.test.ts"],"status":"done","commit":"228e7aa27a134ff4684f5e1713598dad78cf3174","evidence":"2026-12-03T13:17:33.391Z: 6 of 6 criteria proved. Tokens 2706871, wall clock 583 s, human touches 0. Levels: t2 haiku/low, reviewer haiku/high."}
]
```

## How it runs

1. Two checkpoints, with one task each. c2 starts from c1's commit.
2. The driver builds each task, proves its criteria, has a reviewer read the diff, runs the `use` command and commits.
3. The `use` commands start the real `bin/selfwind.ts daemon` with a throwaway home and read the fragment over HTTP:
   - c1: `board seats entry` shows the compact seat row.
   - c2: `board entry` shows that the cards still match `selfwind status --all`.
4. There is no new route and no new watcher. The pill text travels in the fragment that every push already sends.
5. This plan names no manual action. Nothing in it needs a human.

## The proof

```json
[
  {"id":"reproduce","task":"t1","claim":"main#board takes no box of its own, so the parts of the fragment are flex items of the view with 24px between rows.","test":["node","--test","--test-name-pattern","board gap","test/board.test.ts"],"mutation":{"file":"src/board.ts","intent":"Give main#board a block layout again, so the gap of the view does not reach the parts of the fragment.","find":"#board { display: contents; }","replace":"#board { display: block; }"},"status":"passed","evidence":"2026-12-03T13:07:34.177Z test 150 ms, changed run exit 1"},
  {"id":"board-bug-title","task":"t1","claim":"A bug goal or bug plan is titled with the sentence after Bug:, its first letter upper-cased.","test":["node","--test","--test-name-pattern","board title","test/board.test.ts"],"mutation":{"file":"src/board.ts","intent":"Keep the Bug: prefix on the text the title is cut from.","find":"let text = bugTitle(readFileSync","replace":"let text = (readFileSync"},"status":"passed","evidence":"2026-12-03T13:07:34.481Z test 151 ms, changed run exit 1"},
  {"id":"board-now-building","task":"t1","claim":"A Ready plan that the builder line names is a Building card and is counted in Building.","test":["node","--test","--test-name-pattern","board now building","test/board.test.ts"],"mutation":{"file":"src/board.ts","intent":"Keep a Ready plan that is on the line in Ready.","find":"? 'Building' : (p.state as Lane);","replace":"? 'Ready' : (p.state as Lane);"},"status":"passed","evidence":"2026-12-03T13:07:35.165Z test 350 ms, changed run exit 1"},
  {"id":"board-pill-text","task":"t1","claim":"The fragment starts with a hidden data-pill line that says build 1/1 while the builder is busy and build 0/1 when it is idle.","test":["node","--test","--test-name-pattern","board pill text","test/board.test.ts"],"mutation":{"file":"src/board.ts","intent":"Say build 1/1 also when the builder is idle.","find":"'0/1' : '1/1'","replace":"'1/1' : '1/1'"},"status":"passed","evidence":"2026-12-03T13:07:35.464Z test 147 ms, changed run exit 1"},
  {"id":"board-pill-script","task":"t1","claim":"Each push copies the data-pill text into the header pill, and a lost stream marks the pill off.","test":["node","--test","--test-name-pattern","board pill script","test/board.test.ts"],"mutation":{"file":"src/board.ts","intent":"Leave the pill text as it is on a push instead of copying the data-pill text.","find":"pillText.textContent = p.textContent;","replace":"void p;"},"status":"passed","evidence":"2026-12-03T13:07:35.744Z test 140 ms, changed run exit 1"},
  {"id":"board-below","task":"t1","claim":"The selected plan panel stays shown and asks to pick a card when no card is chosen.","test":["node","--test","--test-name-pattern","board below","test/board.test.ts"],"mutation":{"file":"src/board.ts","intent":"Hide the plan panel again when the choice is cleared.","find":"planClose.hidden = true;","replace":"panel.hidden = true;"},"status":"passed","evidence":"2026-12-03T13:07:36.023Z test 138 ms, changed run exit 1"},
  {"id":"board-seats-compact","task":"t1","claim":"A seat row shows the name, week N% and a thin bar, and the seats panel ends with its note.","test":["node","--test","--test-name-pattern","board seats compact","test/board.test.ts"],"mutation":{"file":"src/board.ts","intent":"Draw the seat bar without the bar-thin class.","find":"class=\"bar bar-thin\"","replace":"class=\"bar\""},"status":"passed","evidence":"2026-12-03T13:07:36.302Z test 136 ms, changed run exit 1"},
  {"id":"board-seats-detail","task":"t1","claim":"A seat with no live week window carries the five-hour text and the read age in its title.","test":["node","--test","--test-name-pattern","board seats compact","test/board.test.ts"],"mutation":{"file":"src/board.ts","intent":"Leave the read AGE part out of the title of a seat whose week is null or already reset.","find":"detail: `${five} · ${read}` };","replace":"detail: `${five}` };"},"status":"passed","evidence":"2026-12-03T13:07:36.588Z test 135 ms, changed run exit 1"},
  {"id":"board-look-one","task":"t1","claim":"The page's CSS holds each header, pill, plan panel and seats rule of the prototype exactly once.","test":["node","--test","--test-name-pattern","board look one","test/board.test.ts"],"mutation":{"file":"src/board.ts","intent":"Give the dot of a pill marked off the green background instead of coral.","find":".pill[data-off] .dot { background: var(--coral); }","replace":".pill[data-off] .dot { background: var(--green); }"},"status":"passed","evidence":"2026-12-03T13:07:36.867Z test 140 ms, changed run exit 1"},
  {"id":"board-advice","task":"t2","claim":"A Needs answer card shows each question without its id and its recommendation after Advice:.","test":["node","--test","--test-name-pattern","board questions","test/board.test.ts"],"mutation":{"file":"src/board.ts","intent":"Write Recommendation: again in place of Advice:.","find":"<span class=\"rec\">Advice:</span> ${escapeHtml(q.recommendation)}","replace":"<span class=\"rec\">Recommendation:</span> ${escapeHtml(q.recommendation)}"},"status":"passed","evidence":"2026-12-03T13:16:26.505Z test 147 ms, changed run exit 1"},
  {"id":"board-card-chips","task":"t2","claim":"A marked card carries its mark as a coral chip after the id in its meta row.","test":["node","--test","--test-name-pattern","board card chips","test/board.test.ts"],"mutation":{"file":"src/board.ts","intent":"Leave the bug chip out of the meta row of a card.","find":"${markChip(card.mark)}</p>","replace":"</p>"},"status":"passed","evidence":"2026-12-03T13:16:26.804Z test 147 ms, changed run exit 1"},
  {"id":"board-building-head","task":"t2","claim":"The Building head says 1 at a time before its count.","test":["node","--test","--test-name-pattern","board building head","test/board.test.ts"],"mutation":{"file":"src/board.ts","intent":"Leave 1 at a time out of the Building head.","find":"const label = lane === 'Building' ? '1 at a time · ' : '';","replace":"const label = lane === 'Building' ? '' : '';"},"status":"passed","evidence":"2026-12-03T13:16:27.106Z test 147 ms, changed run exit 1"},
  {"id":"board-look-two","task":"t2","claim":"The page's CSS holds each card, button, tab, lane head, plan number and New goal rule of the prototype exactly once.","test":["node","--test","--test-name-pattern","board look two","test/board.test.ts"],"mutation":{"file":"src/board.ts","intent":"Mark the selected card with an outline again instead of a yellow border.","find":".card[aria-current=\"true\"] { border-color: var(--yellow); }","replace":".card[aria-current=\"true\"] { outline: 4px solid var(--yellow); outline-offset: 3px; }"},"status":"passed","evidence":"2026-12-03T13:16:27.401Z test 145 ms, changed run exit 1"},
  {"id":"board-goal-panel","task":"t2","claim":"The New goal form opens with its title and a hint label tied to the textarea by id.","test":["node","--test","--test-name-pattern","board new goal","test/board.test.ts"],"mutation":{"file":"src/board.ts","intent":"Drop the for attribute that ties the hint label to the textarea.","find":"<label class=\"hint\" for=\"intake-idea\">","replace":"<label class=\"hint\">"},"status":"passed","evidence":"2026-12-03T13:16:27.695Z test 143 ms, changed run exit 1"},
  {"id":"board-intake-idea","task":"t2","claim":"An intake record shows the idea as text in a bold paragraph after the repo chip.","test":["node","--test","--test-name-pattern","board intake text","test/board.test.ts"],"mutation":{"file":"src/board.ts","intent":"Leave the intake-idea paragraph out of the record.","find":"box.appendChild(el('p', 'intake-idea', plain(rec.idea)));","replace":"void rec.idea;"},"status":"passed","evidence":"2026-12-03T13:16:27.994Z test 150 ms, changed run exit 1"}
]
```

## Review and hand over

The reviewer checks four things:

- Every pinned line that is not marked replaced still stands exactly once in `src/board.ts`.
- The older criteria named in Read first still fail under their mutations.
- No text from a repo, a seat or the daemon reaches the page unescaped. This includes the seat `title` attribute and the intake idea.
- The page still has one address, the fonts link, and one inline script.

The differences from the prototype that this plan leaves alone, on purpose:

- **The + Add repo tab and the Add a repo panel.** Goal 0044 brings them.
- **The intake line.** This covers the Intake now and Intake waiting panels, one intake at a time with Remove and Skip ahead, the intake count in the pill, and the button label "Add to the intake". The daemon has no intake line yet, so the board keeps "Show the direction" and the repo picker until a goal adds the line.
- **The toast.** The `said` line stays. It holds the steps of a do-it-yourself answer, which a toast would hide after a few seconds.
- **Text that exists only in the prototype.** The "example data · prototype v2" label, the formats `0.9M` and `7 min`, the card meta "planning · opus/high · seat", and "checkpoint 1 of 1" are example values. The board keeps its exact numbers, the four numbers of the plan panel (Sessions included), "N of M checkpoints done" and "on the line now".
- **The problem lines and the offline banner.** The prototype has no such states, so they stay.
- **The lane in the plan panel and in `selfwind status`.** Both still say Ready for a plan that is being planned. Only the board card moves it to Building, because only the board reads the builder line. Moving the others would mean a change to `status.ts`, which a later goal can make.

Next: goal 0043, the design system for agents, and goal 0044, attach a repo from the board.

## Replaced

- board-card-chips, replaced by 0048-short-plan-names-today-a-plan-id-is-the: A marked card carries its mark as one coral chip in its label row after the repo chip, and the row shows no plan id.
- board-intake-idea, replaced by 0052-keep-line-breaks-idea: An intake record shows the idea's text without its Image lines as text in a bold paragraph after the repo chip, keeping its line breaks, followed by a thumbnail for each Image line.
