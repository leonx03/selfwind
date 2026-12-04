# Plan 0048: short plan names on the board, and short slugs for new plan ids

## Goal

Right now the board puts the full plan id (for example `0044-attach-a-repo-from-the-board-today-a`) on every card and at the top of the panel. A new id is the number plus the first words of the goal, cut at 40 characters. The owner finds this unclear and decided on 2026-12-03:

- The board shows a plan as `#<number> <title>`, for example `#44 Attach a repo from the board`.
- A card shows no plan id. It has a row of labels first: the repo chip, the bug and priority chip, and the kind badge of plan 0047 when there is one. The title follows on its own line, after a `#<number>` in mono.
- The full id appears only in the panel's details: its meta line and its "from" line.
- A label never breaks inside itself. Each chip keeps its text on one line (`white-space: nowrap`). When the row is too narrow, the row wraps and a whole label moves to the next line, with a gap between labels.
- The panel title and the "Started …" line of an intake also show `#<number>`.
- A new plan id is the number plus a short slug. The slug is at most 4 meaningful words from the goal's first sentence, with filler words left out. A bug goal's slug starts with `bug`.
- Existing ids stay as they are. Nothing on disk or in git is renamed.

The two open points, settled here from the code:

- **Where the title comes from.** `selfwind start` makes the id in `planIdFor` (`src/cmd/start.ts`) before any planner runs, so no plan title exists yet. The slug therefore comes from the goal's first sentence. This is the same text the board already shows as the title of a plan that has only a goal (`titleOf` in `src/board.ts`).
- **`selfwind status`.** It keeps printing the id. The id is what the terminal commands take, and with short slugs it already reads well.

## Read first

A builder reads Goal, Read first, How it runs and its own task. Nothing else.

- The id of this plan is `0048-short-plan-names-today-a-plan-id-is-the`.

**Code rules for every task**

- TypeScript that Node 24 runs directly. No build step, no dependencies, nothing to install.
- Tests use `node:test` and `node:assert/strict`.
  - A test that builds fixtures builds them in a fresh directory under `os.tmpdir()` and removes it.
  - A test file imports nothing from another test file.
- Each test of a criterion, and each test a checkpoint's `use` runs, has a name that starts with the pattern of its command. No other test name in that file contains that pattern.
- No secret-shaped literal anywhere, tests included. Everything is in English.

**Work rules for every task**

- Cap every test run at 300 s. Run your own test files in full before you reply; the driver runs the whole suite.
- Never start a real session. Never run `claude`, `npm`, `selfwind queue`, `selfwind start`, `selfwind run`, `selfwind plan`, `selfwind act` or `selfwind daemon` yourself. Tests that start the CLI or the daemon in a temp home and a temp repo, as the existing tests do, are fine.
- Never run `selfwind prove` on a plan file under `plans/` of your working directory. Try your pins with the pins command.
- A test that exists does not change, except where a task says so. New tests go at the end of their file.

**Plan 0047 runs on the same lines.** Plan `0047-question-cards-and-the-selected-plan` is ahead of this one in the queue. Its task t3 adds `export function numberOf(id: string): string | null` to `src/board.ts`, and puts `<span class="id" title="<id>">#<n></span>` and a kind badge `<span class="badge">…</span>` into the card's meta row. Its task t4 puts `#<n> ` before the panel title.

Read `src/board.ts` as it stands when you build:

- **If `numberOf` is there** (0047 has shipped), reuse it as it is. Keep 0047's badge as a label in the row. Change only what this plan changes.
- **If `numberOf` is not there**, add it with exactly 0047's rule: `#<n>` from a leading `<digits>-` without leading zeros (`0044-x` gives `#44`, `0-x` gives `#0`), else `null` (`x-1` and `44` give `null`).

Either way, the end state is the one this plan describes.

**Pinned lines.** Criteria of earlier plans pin texts in the files this plan owns. `plans record` in `test/plans-record.test.ts` checks that each one still stands in its file exactly once. Every pinned text stays exactly once, except the criteria this plan marks replaced. The ones next to the change are:

- `src/board.ts`:
  - `${markChip(card.mark)}</p>` (`board-card-chips`, 0042). The text stays, but the claim of `board-card-chips` ("after the id in its meta row") no longer holds, so t1 replaces it.
  - ` tabindex="0">${parts.join('')}` (0036)
  - `if (existsSync(goalPath)) {` (0033)
  - `let text = bugTitle(readFileSync` (0042)
  - `export const LANES: readonly Lane[] = ['Needs answer', 'Ready', 'Building'];` (0033)
  - `box.appendChild(el('p', 'intake-idea', plain(rec.idea)));` (0042)
  - `planClose.hidden = true;` (0042)
  - `#plan-body { display: flex; flex-direction: column; gap: 12px; }` (0046)
  - Every pin of plan 0047 when it has shipped, except those of the criteria t1 replaces in it.
- `src/boardplan.ts`: `<dd data-num="touches">${s.touches}</dd>`, `para.push(line.trim());`, `const listed = repos.find((r) => sameRepo(r.path, repo));` and `import { branchName, gitAsync } from './tree.ts';`.
- `src/cmd/start.ts`:
  - `writeFileSync(join(opts.root, goalFile(planId)), `${goal}\n`);` (0009)
  - `if (isHighGoal(goal))` (0039)

  No criterion pins `slugOf`, `SLUG_MAX` or `planIdFor`.

**What exists**, read on 2026-12-03 with main at 283f304:

- **`src/cmd/start.ts`**
  - `slugOf(goal)` lower-cases the goal, splits it on `[^a-z0-9]+`, and joins words with `-` while the slug stays within `SLUG_MAX = 40`. A first word longer than 40 is cut to 40. No word gives `plan`.
  - `planIdFor(root, goal)` returns `<highest number in plans/ + 1, 4 digits>-<slugOf(goal)>`.
  - `startGoal` calls `planIdFor` once and writes `plans/<id>.goal.txt`.
- **`test/start.test.ts`**
  - It has three `planIdFor` tests at about lines 355–375. They expect:
    - `0001-add-a-version-command-that-prints-the`
    - `0001-plan` for `!!!`
    - `0008-plan`
    - `0001-${'a'.repeat(40)}`
    - `0001-fix-the-bug` for `'  Fix: the BUG!  '`
  - Four tests at lines 841–915 start the goal `Add a thing` and expect the id `0001-add-a-thing`: `start records` (lines 846–849), `the start command writes the goal down…` (lines 861–862), `start tells the daemon` (lines 889–890) and `start unlisted` (line 908). The test `the start command writes the goal down…` runs the real CLI through `cliAt(dir, home, ['start', …])` in a temp dir and a temp home whose `.selfwind/seats.json` holds `{`.
- **`src/board.ts`**
  - `titleOf(root, id)` works like this:
    - It takes the plan's `# ` line without `Plan <id>: ` and with `bugTitle` applied.
    - Otherwise it takes the goal: white space squeezed, `bugTitle`, cut at the first `: ` or `. `, at most 80 characters.
    - Otherwise it uses the id.
  - `cardHtml` (line 222) writes `<p class="meta"><span class="chip chip-N">repo</span> <span class="id">id</span>${markChip(card.mark)}</p>`, then `<h3 class="title">title</h3>`. The repo chip text is `basename(card.repo)`.
  - `markChip` gives ` <span class="chip chip-bug">bug · high</span>`.
  - The CSS has `.chip { … padding: 2px 7px; }` without `nowrap`, and no `.meta` rule.
  - `SCRIPT` `recordOf` writes `'Started ' + rec.plans.join(', ') + ': the new cards are in Ready.'` for a started intake.
- **`src/boardplan.ts`**
  - `planPanel` (line 143) writes `<h2 class="plan-title">${escapeHtml(titleOf(root, id))}</h2>`.
  - Then it writes `<p class="plan-meta">` with repo, id and lane, and `<p class="from">plans/<id>.md …</p>`. These keep the id.
- **`test/daemon-cmd.test.ts`** starts the real daemon in a temp home with `startDaemonCli(home, '0')`, finds the board address with `boardUrl`, fetches `/board` and `/plan?repo=…&id=…`, and stops it with `stopDaemon`. Repos come from `makeRepo({...})` and `writeRepos([{ path, branch: 'other' }], home)`. Plan files come from `planFor('t1')`, whose title is `Plan t1`.
- **The artboards**
  - `design/project/Board.dc.html`:
    - The three card templates (lines 129, 157, 173) each open their label row with `<span style="display: flex; gap: 8px; align-items: center; flex-wrap: wrap">`. The row holds the repo chip (`{{ item.repo }}`), a dim mono `<span …>{{ item.id }}</span>` and the bug chip (`{{ item.bugLabel }}`).
    - The title lines are `<span style="font-family: 'Rubik', …">{{ item.title }}</span>` (lines 130, 158, 174).
    - The Selected plan title is `{{ sel.title }}` (line 188). The meta line `{{ sel.repo }} · {{ sel.id }} · {{ sel.lane }}` stays.
    - `renderVals` builds every item with `deco(p)` (line 270). Each example plan has an `id` such as `0043-attach-from-board`.
  - `design/project/Components.dc.html`: the Cards section (lines 37–56) has three cards. Their label rows (lines 39, 46, 51) hold a dim mono id span with the literal texts `0043-attach-from-board`, `0041` and `0040`. Their titles are `Attach a repo from the board`, `One red suite run reverts or stops a plan` and `A model limit blocks the whole seat`. The first row has no `flex-wrap`. The chips have `border-radius: 6px; padding: 2px 7px` and no `nowrap`.
- **Tests that assert the old card or title line:**
  - `test/board.test.ts`:
    - `board lanes` (lines 115, 116, 123)
    - `priority board` (line 1315). Its repo is a temp directory `root`, so its repo chip reads `basename(root)`, not `alpha`.
    - `board card chips` (line 1341)
    - the started intake line at about line 1052 (`Started 0040-a, 0041-b: …`)
  - `test/boardplan.test.ts`: lines 128 and 219 (`<h2 class="plan-title">…`).
  - `test/daemon-cmd.test.ts`: line 821 in `board plan entry` (`<h2 class="plan-title">Plan t1</h2>` for the plan `0001-a`).

## Tasks

```json
[
  {"id":"t1","checkpoint":"c1","title":"The board shows #number and title: no id on a card, a wrapping label row whose chips never break, #number in the card title, the panel title and the started intake line","owns":["src/board.ts","src/boardplan.ts","test/board.test.ts","test/boardplan.test.ts","test/daemon-cmd.test.ts","design/project/Board.dc.html","design/project/Components.dc.html","plans/0042-bug-the-board-page-does-not-follow-the.md","plans/0047-question-cards-and-the-selected-plan.md"],"waits":[],"why":""},
  {"id":"t2","checkpoint":"c2","title":"A new plan id is the number plus at most 4 meaningful words of the goal's first sentence","owns":["src/cmd/start.ts","test/start.test.ts"],"waits":[],"why":""}
]
```

### t1

Read first: `DESIGN.md`, `design/project/Board.dc.html`, `design/project/Components.dc.html`.

**`src/board.ts`:**

- `numberOf`: reuse it or add it, as Read first says. It is exported.
- **`cardHtml`, the label row.**
  - The row is `<p class="meta">` with the repo chip, then 0047's badge when that code is there, then `${markChip(card.mark)}</p>`. The pinned text stays contiguous.
  - The row holds no id and no number: no `<span class="id"…>`, no `plan-no`, no `#<n>`.
  - The card has no `title` attribute holding the id. `data-id` on the `article` stays, because the script needs it.
- **`cardHtml`, the title line.**
  - When `numberOf(card.id)` is not `null`: `<h3 class="title"><span class="plan-no">#<n></span> <escaped title></h3>`.
  - Otherwise: `<h3 class="title"><escaped title></h3>`.
- **CSS.**
  - Add `white-space: nowrap;` as the last declaration of the `.chip { … }` rule.
  - The rule `.meta { display: flex; flex-wrap: wrap; gap: 6px 8px; align-items: center; margin: 0; }` stands exactly once. It is already there when 0047 has shipped.
  - Add `.plan-no { font-family: 'IBM Plex Mono', ui-monospace, Consolas, monospace; font-size: 13px; font-weight: 600; color: var(--muted); }`.
  - The other rules stay.
- **`SCRIPT`.**
  - Add `function shortName(id)` in ES5 style. It gives `'#' + Number(<leading digits>)` for an id matching `/^(\d+)-/`, else the id as it is.
  - The started line becomes `'Started ' + rec.plans.map(shortName).join(', ') + ': the new cards are in Ready.'`. It is still set as text, never as HTML.

**`src/boardplan.ts`:**

- The panel title is `<h2 class="plan-title"><span class="plan-no">#<n></span> <escaped title></h2>` when `numberOf(id)` is not `null`, else `<h2 class="plan-title"><escaped title></h2>`.
- `numberOf` is imported from `./board.ts`.
- When 0047's `${numberOf(id)} ` prefix is there, it becomes this span.
- The `plan-meta` line and the `from` line keep the id.
- Nothing else changes. The source stays free of the words in the regex of `plan panel numbers`.

**Artboards:**

- **`design/project/Board.dc.html`**
  - `deco(p)` gets `num: '#' + Number(p.id.split('-')[0])`. The value behind `sel` gets the same `num`.
  - On each of the three card templates:
    - Drop the `<span …>{{ item.id }}</span>` from the label row.
    - The row's opening span becomes `<span style="display: flex; gap: 6px 8px; align-items: center; flex-wrap: wrap">`.
    - The `<span style="…">` that holds `{{ item.repo }}` and the one that holds `{{ item.bugLabel }}` each end their style with `; white-space: nowrap`.
    - The title line becomes `<span style="font-family: 'Rubik', …">` (style unchanged) + `<span style="font-family: 'IBM Plex Mono', ui-monospace, monospace; font-size: 13px; font-weight: 600; color: #CFC8E8">{{ item.num }}</span> {{ item.title }}</span>`.
  - The Selected plan title becomes `<span …>{{ sel.num }}</span> {{ sel.title }}</span>`, with the same mono span style, inside its existing span.
  - The `aria-label="Open {{ item.id }}"` and the meta line `{{ sel.repo }} · {{ sel.id }} · {{ sel.lane }}` stay.
- **`design/project/Components.dc.html`**, the Cards section only (from `>Cards</span>` to `The shadow tells the lane`):
  - Each of the three label rows opens with `<span style="display: flex; gap: 6px 8px; align-items: center; flex-wrap: wrap">`.
  - Drop the dim mono id spans `0043-attach-from-board`, `0041` and `0040` from those rows.
  - Every chip there (a span whose style holds `border-radius: 6px; padding: 2px 7px`) ends its style with `; white-space: nowrap`.
  - The three titles become `<span style="font-family: 'IBM Plex Mono', ui-monospace, monospace; font-size: 13px; font-weight: 600; color: #CFC8E8">#43</span> Attach a repo from the board`, `…#41</span> One red suite run reverts or stops a plan` and `…#40</span> A model limit blocks the whole seat`, each inside its existing Rubik span.

**`plans/0042-bug-the-board-page-does-not-follow-the.md`:** add `## Replaced` as its last section, with this line:

`- board-card-chips, replaced by 0048-short-plan-names-today-a-plan-id-is-the: A marked card carries its mark as one coral chip in its label row after the repo chip, and the row shows no plan id.`

**`plans/0047-question-cards-and-the-selected-plan.md`:** change it only when 0047 has shipped, that is, when `numberOf` was already in `src/board.ts`. Add these lines to its `## Replaced` section, creating the section as the last one if it has none:

- `- card-meta-number, replaced by 0048-short-plan-names-today-a-plan-id-is-the: numberOf gives #n without leading zeros, and the number stands at the start of the card's title line; the card shows no id.`
- `- card-compact-badge, replaced by 0048-short-plan-names-today-a-plan-id-is-the: The label row of a card shows the repo chip and the badge of the kind of stop, and #number stands in the title line.`

Replace only those whose pinned text or test this task breaks. Do not touch the file when 0047 has not shipped.

**Existing tests, the only changes:**

- In `board lanes` (repo `/r/alpha` and `/r/beta`):
  - Line 115 becomes `<p class="meta"><span class="chip chip-0">alpha</span></p>`.
  - Line 123 becomes `<p class="meta"><span class="chip chip-1">beta</span></p>`.
  - `<h3 class="title">Alpha question</h3>` becomes `<h3 class="title"><span class="plan-no">#1</span> Alpha question</h3>`.
  - `<h3 class="title">Beta ready</h3>` becomes `<h3 class="title"><span class="plan-no">#2</span> Beta ready</h3>`.
- In `priority board`, line 1315 becomes `` `<span class="chip chip-0">${escapeHtml(basename(root))}</span> <span class="chip chip-bug">bug · high</span></p>` ``. The chip text comes from the temp repo's base name. Import `basename` from `node:path` and `escapeHtml` from `../src/board.ts`, or wherever the file already gets them, when the file lacks them.
- In `board card chips`, line 1341 becomes `<span class="chip chip-0">alpha</span> <span class="chip chip-bug">bug · high</span></p>`.
- The started intake assertion becomes `Started #40, #41: the new cards are in Ready.`. In `board intake text`, `Started <em>p</em>: …` stays as it is, because that id has no number.
- When 0047 has shipped, its tests that assert `<span class="id" title="…">#44</span>` in the row change to the new row and title line.
- In `test/boardplan.test.ts`, lines 128 and 219 become:
  - `<h2 class="plan-title"><span class="plan-no">#1</span> Plan planof</h2>`
  - `<h2 class="plan-title"><span class="plan-no">#1</span> &lt;b&gt;a&lt;/b&gt; &amp; co</h2>`

  The same applies to 0047's `#1 Plan planof` form if it is there.
- In `test/daemon-cmd.test.ts`, line 821 of `board plan entry` becomes `<h2 class="plan-title"><span class="plan-no">#1</span> Plan t1</h2>`.

**New tests in `test/board.test.ts`:**

- `short names card: a card shows no plan id and its label row holds no number`.
  - The card is `0044-attach-a-repo-from-the-board-today-a`, with the mark `bug, high` and the title `Attach a repo from the board`.
  - The text between the end of the `article` open tag and `</article>` does not hold `0044-attach` and does not hold `class="id"`.
  - The `<p class="meta">…</p>` of that card holds neither `#44` nor `plan-no`.
  - The `article` open tag still holds `data-id="0044-attach-a-repo-from-the-board-today-a"` and holds no `title=`.
- `short names number: numberOf drops leading zeros and needs a leading number`.
  - `numberOf('0044-x')` is `#44` and `numberOf('0-x')` is `#0`.
  - `numberOf('x-1')` and `numberOf('44')` are `null`.
- `short names title: the title line starts with the number`.
  - That card holds `<h3 class="title"><span class="plan-no">#44</span> Attach a repo from the board</h3>`.
  - A card with the id `plain` and the title `T` holds `<h3 class="title">T</h3>`.
  - A title `<b>` comes out escaped.
- `short names labels: a chip never breaks and the row wraps whole labels`.
  - In `pageHtml('tok').split('\n')`, the line that starts with `.chip {` holds `white-space: nowrap;`.
  - The line `.meta { display: flex; flex-wrap: wrap; gap: 6px 8px; align-items: center; margin: 0; }` stands exactly once.
  - The `.plan-no {` line stands exactly once.
- `short names intake: a started intake names its plans by number`.
  - With `boardRig()`, a started intake with the plans `['0048-a', 'x']` shows the text `Started #48, x: the new cards are in Ready.`.
  - No node of the list has `innerHTML` set.
- `short names design: the artboards show no id on a card and #number before the title`. It reads both artboards with `readFileSync` from the repo root, found from the test file's own URL.
  - `design/project/Board.dc.html`:
    - It does not hold `>{{ item.id }}</span>`.
    - `>{{ item.num }}</span> {{ item.title }}</span>` stands 3 times.
    - `>{{ sel.num }}</span> {{ sel.title }}</span>` stands once.
    - `display: flex; gap: 6px 8px; align-items: center; flex-wrap: wrap` stands at least 3 times.
    - Every match of `/<span style="([^"]*)">\{\{ item\.(repo|bugLabel) \}\}<\/span>/g` (6 or more) has `white-space: nowrap` in its style.
  - `design/project/Components.dc.html`, the text from `>Cards</span>` to `The shadow tells the lane`:
    - It does not hold `>0043-attach-from-board<`, `>0041<` or `>0040<`.
    - It holds `>#43</span> Attach a repo from the board</span>`, `>#41</span> One red suite run reverts or stops a plan</span>` and `>#40</span> A model limit blocks the whole seat</span>`.
    - `display: flex; gap: 6px 8px; align-items: center; flex-wrap: wrap` stands 3 times.
    - Every `style="…"` in it that holds `border-radius: 6px; padding: 2px 7px` also holds `white-space: nowrap`, and there is at least one.

**New test in `test/boardplan.test.ts`:** `short names panel: the panel title shows the number, a plan without one shows the title alone, and the meta line keeps the id`.

- The plan `0044-a` has a plan file titled `Plan planof`:
  - The body holds `<h2 class="plan-title"><span class="plan-no">#44</span> Plan planof</h2>`.
  - The body holds `<span class="id">0044-a</span>` in the `plan-meta` line.
- The plan `plain` in the same repo has a plan file titled `Plan planof`. Its body holds `<h2 class="plan-title">Plan planof</h2>` and does not hold `plan-no`.

**New test in `test/daemon-cmd.test.ts`:** `short names entry: through the real daemon, a card shows #number and title without its id, and the panel title shows #number while its meta line keeps the id`, with `{ timeout: 120000 }`, built like `board plan entry`.

- Setup:
  - A temp home and a repo from `makeRepo({ 'plans/0044-attach-a-repo.goal.txt': 'Attach a repo from the board. Today a plan id is long\n', 'plans/0045-b.md': planFor('t1') })`.
  - Put the repo on the list with `writeRepos([{ path: repo, branch: 'other' }], home)`.
  - Start the daemon with `startDaemonCli(home, '0')` and get the address with `boardUrl`.
- The `/board` fragment:
  - It holds `<h3 class="title"><span class="plan-no">#44</span> Attach a repo from the board</h3>`.
  - The text of the `0044-attach-a-repo` card between the end of its `article` open tag and `</article>` does not hold `0044-attach`.
- `/plan?repo=<repo>&id=0045-b` gives 200, and its body:
  - holds `<h2 class="plan-title"><span class="plan-no">#45</span> Plan t1</h2>`;
  - holds `<span class="id">0045-b</span>`.
- In `finally`: stop the daemon and remove the home and the repo.

### t2

**`src/cmd/start.ts`**, `slugOf(goal)` is rewritten. `planIdFor` and `startGoal` keep their signatures and their callers.

**Constants:**

- `SLUG_WORDS = 4`.
- `SLUG_MAX = 40` stays.
- `FILLER`: a `Set` of these words: `a`, `an`, `the`, `of`, `from`, `to`, `for`, `in`, `on`, `at`, `by`, `with`, `and`, `or`, `is`, `are`, `was`, `be`, `has`, `have`, `it`, `its`, `this`, `that`, `today`, `when`, `as`, `into`, `so`, `then`. It sits on one line.

**Steps:**

1. **Squeeze.** Squeeze the white space of the goal (line breaks included) to single spaces and trim it.
2. **Bug goal.** When the text starts with `Bug: `, it is a bug goal: drop that prefix.
3. **First sentence.** Cut the text at the first `: ` or `. `, whichever comes first, the same cut as `titleOf` in `src/board.ts`.
4. **Words.** Lower-case the sentence, split it on `[^a-z0-9]+`, and drop empty words and `FILLER` words.
5. **Slug.**
   - Start the list with `bug` for a bug goal.
   - Then take words in order until the list holds `SLUG_WORDS` words.
   - Join with `-` while the slug stays within `SLUG_MAX`, and stop at the first word that would take it past. A first word longer than `SLUG_MAX` is cut to `SLUG_MAX`, as today.
6. **Nothing left.** No word at all gives `plan`.

**Existing tests, the only changes:**

- `planIdFor starts at 0001 …` expects `0001-add-version-command-prints`.
- `planIdFor cuts the slug at 40 characters …` expects `0001-fix` for `'  Fix: the BUG!  '`.
- The other `planIdFor` expectations stay: `0001-plan`, `0008-plan` and `0001-${'a'.repeat(40)}`.
- Every `0001-add-a-thing` becomes `0001-add-thing`, in these places:
  - `start records`, lines 846–849: the result, the goal file path, the log line and the directory list.
  - `the start command writes the goal down…`, lines 861–862: the stdout and the goal file path.
  - `start tells the daemon`, lines 889–890.
  - `start unlisted`, line 908.

  The goal text `Add a thing` and the file content `Add a thing\n` stay.

**New tests in `test/start.test.ts`.** Each one calls `planIdFor` in a fresh directory, except `short id entry`.

- `short id words: a slug holds at most 4 meaningful words`.
  - `Publish selfwind to npm and pypi when a tag is pushed` gives `0001-publish-selfwind-npm-pypi`.
  - `Give the planner a deadline of its own` gives `0001-give-planner-deadline-own`.
- `short id filler: filler words never stand in a slug`.
  - `Attach a repo from the board. Today a plan id is long` gives `0001-attach-repo-board`.
  - `The a of` gives `0001-plan`.
- `short id sentence: the slug comes from the first sentence only`.
  - `Short plan names. Today a plan id is the number` gives `0001-short-plan-names`.
  - `Board part 3 of 5: new goal from the page` gives `0001-board-part-3-5`.
- `short id first cut: the cut is at whichever of a colon or a full stop comes first`.
  - `Rename the flag. Reason: old` gives `0001-rename-flag`.
  - `Board part 3: new goal. More` gives `0001-board-part-3`.
- `short id squeeze: a line break counts as a space before the cut`.
  - `'Add a cache.\nKeep it warm'` gives `0001-add-cache`.
- `short id length: a slug stays within 40 characters`.
  - `Internationalization accessibility documentation configuration` gives `0001-internationalization-accessibility`.
- `short id bug: a bug goal's slug starts with bug`.
  - `Bug: the selected plan panel has no gap` gives `0001-bug-selected-plan-panel`.
  - `Bug: the` gives `0001-bug`.
- `short id entry: the start command gives a new plan a short id`. It is built like `the start command writes the goal down…`: `withDir`, `withHome`, and `.selfwind/seats.json` holding `{`.
  - `cliAt(dir, home, ['start', 'Publish selfwind to npm and pypi when a tag is pushed'])` exits 0.
  - Its stdout is `plan 0001-publish-selfwind-npm-pypi\nready 0001-publish-selfwind-npm-pypi: selfwind queue carries it on\n`.
  - `plans/0001-publish-selfwind-npm-pypi.goal.txt` exists.

## Checkpoints

```json
[
  {"id":"c1","title":"The board shows #number and title","delivers":"A card shows a wrapping row of labels that never break inside, then #number and the title; no plan id stands on a card. The panel title and the started intake line show #number, and the panel's details keep the id. The Board and Components artboards show the same.","use":["node","--test","--test-name-pattern","short names entry","test/daemon-cmd.test.ts"],"status":"done","commit":"03c12c9d0d9e5b2e15438a642ff19d1ed7e1e7c0","evidence":"2026-12-03T18:39:14.865Z: 7 of 7 criteria proved. Tokens 3770700, wall clock 466 s, human touches 0. Levels: t1 haiku/high, reviewer sonnet/medium."},
  {"id":"c2","title":"Short slugs for new plan ids","delivers":"selfwind start gives a new plan the id <number>-<at most 4 meaningful words of the goal's first sentence>, with bug first for a bug goal; existing ids are untouched.","use":["node","--test","--test-name-pattern","short id entry","test/start.test.ts"],"status":"done","commit":"008b5e0826587953d9a8818b6bcf59cfc31fa365","evidence":"2026-12-03T18:43:30.953Z: 7 of 7 criteria proved. Tokens 927872, wall clock 255 s, human touches 0. Levels: t2 haiku/low, reviewer haiku/high."}
]
```

## How it runs

1. **c1** has one task, t1. It reads `src/board.ts` first to see whether plan 0047 has shipped, and follows Read first for either case. Its `use` starts the real daemon in a temp home and reads the board and the panel over HTTP.
2. **c2** has one task, t2. It touches no file of c1. Its `use` runs the real `selfwind start` CLI in a temp directory.
3. The driver runs the proof and the whole suite after each checkpoint, including `plans record` for the pins.
4. This plan names no manual action: nothing in it needs a human.

## The proof

```json
[
  {"id":"card-no-id","task":"t1","claim":"A card shows no plan id and no number in its label row: the id stands only in its data-id attribute.","test":["node","--test","--test-name-pattern","short names card","test/board.test.ts"],"mutation":{"file":"src/board.ts","intent":"Write the id span into the label row again, right after the repo chip.","find":"</span>${markChip(card.mark)}</p>","replace":"</span> <span class=\"id\">${escapeHtml(card.id)}</span>${markChip(card.mark)}</p>"},"status":"passed","evidence":"2026-12-03T18:38:59.677Z test 149 ms, changed run exit 1"},
  {"id":"card-number","task":"t1","claim":"numberOf gives #n without leading zeros for an id with a leading number and null otherwise.","test":["node","--test","--test-name-pattern","short names number","test/board.test.ts"],"mutation":{"file":"src/board.ts","intent":"Keep the leading zeros of the number in numberOf.","find":"`#${Number(m[1])}`","replace":"`#${m[1]}`"},"status":"passed","evidence":"2026-12-03T18:38:59.979Z test 145 ms, changed run exit 1"},
  {"id":"card-title-number","task":"t1","claim":"The title line of a card starts with the #number in a plan-no span, and a card without a number shows the title alone.","test":["node","--test","--test-name-pattern","short names title","test/board.test.ts"],"mutation":{"file":"src/board.ts","intent":"Leave the plan-no span out of the title line of a card.","find":"${num === null ? '' : ","replace":"${true ? '' : "},"status":"passed","evidence":"2026-12-03T18:39:00.284Z test 149 ms, changed run exit 1"},
  {"id":"card-labels-nowrap","task":"t1","claim":"Each chip keeps its text on one line, and the label row wraps whole labels with a gap.","test":["node","--test","--test-name-pattern","short names labels","test/board.test.ts"],"mutation":{"file":"src/board.ts","intent":"Drop white-space: nowrap from the .chip rule.","find":"padding: 2px 7px; white-space: nowrap; }","replace":"padding: 2px 7px; }"},"status":"passed","evidence":"2026-12-03T18:39:00.596Z test 154 ms, changed run exit 1"},
  {"id":"intake-started-number","task":"t1","claim":"A started intake names its plans by #number.","test":["node","--test","--test-name-pattern","short names intake","test/board.test.ts"],"mutation":{"file":"src/board.ts","intent":"Join the plan ids of a started intake as they are, without shortName.","find":"rec.plans.map(shortName).join(', ')","replace":"rec.plans.join(', ')"},"status":"passed","evidence":"2026-12-03T18:39:00.904Z test 151 ms, changed run exit 1"},
  {"id":"design-short-names","task":"t1","claim":"The Board and Components artboards show no id on a card, chips that never break, and #number before the card and panel titles.","test":["node","--test","--test-name-pattern","short names design","test/board.test.ts"],"mutation":{"file":"design/project/Board.dc.html","intent":"Put the {{ item.id }} span back into the label row of the first card template.","find":"<sc-for list=\"{{ needs }}\" as=\"item\" hint-placeholder-count=\"1\">","replace":"<sc-for list=\"{{ needs }}\" as=\"item\" hint-placeholder-count=\"1\"><span style=\"font-family: 'IBM Plex Mono', ui-monospace, monospace; font-size: 11px; color: #CFC8E8\">{{ item.id }}</span>"},"status":"passed","evidence":"2026-12-03T18:39:01.217Z test 147 ms, changed run exit 1"},
  {"id":"panel-title-number","task":"t1","claim":"The panel title shows the #number before the title, a plan without a number shows the title alone, and the panel's meta line keeps the id.","test":["node","--test","--test-name-pattern","short names panel","test/boardplan.test.ts"],"mutation":{"file":"src/boardplan.ts","intent":"Leave the plan-no span out of the panel title.","find":"${num === null ? '' : ","replace":"${true ? '' : "},"status":"passed","evidence":"2026-12-03T18:39:02.204Z test 536 ms, changed run exit 1"},
  {"id":"slug-words","task":"t2","claim":"A new slug holds at most 4 meaningful words.","test":["node","--test","--test-name-pattern","short id words","test/start.test.ts"],"mutation":{"file":"src/cmd/start.ts","intent":"Raise SLUG_WORDS from 4 to 5.","find":"const SLUG_WORDS = 4;","replace":"const SLUG_WORDS = 5;"},"status":"passed","evidence":"2026-12-03T18:42:51.388Z test 175 ms, changed run exit 1"},
  {"id":"slug-filler","task":"t2","claim":"Filler words never stand in a new slug.","test":["node","--test","--test-name-pattern","short id filler","test/start.test.ts"],"mutation":{"file":"src/cmd/start.ts","intent":"Take the word from out of the FILLER set.","find":"const FILLER = new Set(['a', ","replace":"const FILLER = new Set(['an', "},"status":"passed","evidence":"2026-12-03T18:42:51.741Z test 172 ms, changed run exit 1"},
  {"id":"slug-sentence","task":"t2","claim":"A new slug comes from the goal's first sentence only.","test":["node","--test","--test-name-pattern","short id sentence","test/start.test.ts"],"mutation":{"file":"src/cmd/start.ts","intent":"Take the words from the whole goal instead of the text before the first colon or full stop.","find":"if (cuts.length > 0) text = text.slice(0, Math.min(...cuts));","replace":"if (cuts.length < 0) text = text.slice(0, Math.min(...cuts));"},"status":"passed","evidence":"2026-12-03T18:42:52.091Z test 173 ms, changed run exit 1"},
  {"id":"slug-first-cut","task":"t2","claim":"The first sentence ends at whichever of a colon or a full stop comes first.","test":["node","--test","--test-name-pattern","short id first cut","test/start.test.ts"],"mutation":{"file":"src/cmd/start.ts","intent":"Cut at the first colon when there is one, and only otherwise at the first full stop.","find":"Math.min(...cuts)","replace":"cuts[0]"},"status":"passed","evidence":"2026-12-03T18:42:52.432Z test 169 ms, changed run exit 1"},
  {"id":"slug-squeeze","task":"t2","claim":"White space in the goal, line breaks included, is squeezed to single spaces before the first-sentence cut.","test":["node","--test","--test-name-pattern","short id squeeze","test/start.test.ts"],"mutation":{"file":"src/cmd/start.ts","intent":"Trim the goal without squeezing its white space.","find":"let text = goal.replace(/\\s+/g, ' ').trim();","replace":"let text = goal.trim();"},"status":"passed","evidence":"2026-12-03T18:42:52.777Z test 170 ms, changed run exit 1"},
  {"id":"slug-length","task":"t2","claim":"A new slug joins words only while it stays within SLUG_MAX characters.","test":["node","--test","--test-name-pattern","short id length","test/start.test.ts"],"mutation":{"file":"src/cmd/start.ts","intent":"Raise SLUG_MAX from 40 to 60.","find":"const SLUG_MAX = 40;","replace":"const SLUG_MAX = 60;"},"status":"passed","evidence":"2026-12-03T18:42:53.120Z test 171 ms, changed run exit 1"},
  {"id":"slug-bug","task":"t2","claim":"The slug of a bug goal starts with bug.","test":["node","--test","--test-name-pattern","short id bug","test/start.test.ts"],"mutation":{"file":"src/cmd/start.ts","intent":"Start the word list of a bug goal empty instead of with bug.","find":"(bug ? ['bug', ...words] : words)","replace":"(bug ? [...words] : words)"},"status":"passed","evidence":"2026-12-03T18:42:53.467Z test 170 ms, changed run exit 1"}
]
```

## Review and hand over

The reviewer checks these things:

- No card in the board fragment shows a plan id outside its `data-id` attribute, and no label row shows a number. Every text from a plan, a goal or an intake is still escaped, and the started line is set as text.
- The panel's `plan-meta` and `from` lines still hold the full id.
- Every pinned line under Read first still stands exactly once, except the criteria marked replaced in plans 0042 and 0047. Plan 0047 is touched only if it had shipped before this build.
- No file under `plans/` was renamed. `planIdFor` changes only the slug of a new id. The number rule and `PLAN_ID` stay as they are.
- The Board and Components artboards show the same card and panel title as the code.

Hand over:

- New goals get ids like `0049-reply-ticket-board`. The ids of plans 0001 to 0048 stay as they are.
- `selfwind status` still prints the id on purpose, because the terminal commands take it.
- If 0047 builds after this plan instead of before, its t3 must keep the label row of this plan: no `span.id` in the row, `#<n>` in the title line. Its lead then re-plans t3 on the failed pins.

## Replaced

- card-no-id, replaced by 0047-question-cards-and-the-selected-plan: A card shows no plan id and no number in its label row; the kind badge stands between the repo chip and the mark chip, as card-compact-badge holds.
- intake-started-number, replaced by 0058-the-board-follows-the-board-artboard-a: A started intake leaves the Intake tab at once and is not drawn; its plans show by #number on their own cards in Ready.
