# Remove the repo dropdown from the New goal form and send the goal to the open tab's repo

## Goal

The New goal form on the board has a plain repo dropdown, `<select name="repo">`, filled by `fillRepos`. The owner finds it ugly and doesn't need it, because the repo tabs at the top already pick the repo. This plan removes the dropdown and `fillRepos` from `src/board.ts`. When the form is sent, the page reads the `repo` query parameter from the board URL, which is the open repo tab, and posts that repo with the idea to `/intake/new`. On the All repos tab the URL has no `repo` parameter, so the goal goes to the first repo in the list that `/intake/list` returns, as the prototype `design/project/Board.dc.html` does (`s.repo === 'all' ? 'selfwind' : s.repo`, where selfwind is its first repo). `test/board.test.ts` covers the form without the dropdown and checks which repo the intake gets. Not touched: the repo tabs, the Add repo flow, the server side of `/intake/new`, and other differences from the prototype such as button labels.

## Read first

- `src/board.ts`: the script lines `var intakeSelect = intakeForm.querySelector('select');` (about line 519), `var repoList = [];` (535), `function fillRepos` (847), `listIntakes` (1225, which calls `fillRepos` while the form is hidden), the submit handler of `intakeForm` (1251, which posts `repo: intakeSelect.value`), and the form markup in `pageHtml` (1392–1394, with the `<select name="repo" aria-label="Repo"></select>` line). The markup array is joined with `'\n'` (line 1439).
- `src/board.ts` repo tabs: the tab links are `/` for All repos and `/?repo=<encodeURIComponent(path)>` for one repo. `/events` already reads `location.search`.
- `test/board.test.ts`: `boardRig` (line 387) with `intakeSelect` (440, 444, 566) and the context's `location: { search: '' }` (532). The tests `board new goal` (1015), `board intake script` (1047, whose first part checks the picker and whose submit sets `r.intakeSelect.value`) and `board image new goal` (2351, which sets `r.intakeSelect.value`).
- `test/plans-record.test.ts`: each plan's `## Replaced` names a criterion once, so one criterion takes one record.

Pinned lines: none. Plan 0035's `board-new-goal` was already replaced by 0042 (its record in `plans/0035-board-part-3-of-5-new-goal-from-the-page.md` names the button claim). That record already covers the criterion, and the test allows only one record per criterion per plan. So this plan adds no record to plan 0035 and leaves that file unchanged. The picker test in `test/board.test.ts` is a test name, not a criterion, so this plan does not pin it.

## Tasks

```json
[
  {"id":"t1","checkpoint":"c1","title":"Drop the repo dropdown and post the open tab's repo, or the first listed repo on All repos","owns":["src/board.ts","test/board.test.ts","design/project/Board.dc.html"],"waits":[],"why":"The form markup, the script that posts the goal, and the rig and tests that drive that script change together, so one task holds them.","rules":[{"rule":"The New goal form holds no repo dropdown, and the hint label is followed directly by the idea field.","test":"board new goal"},{"rule":"A goal sent while a repo tab is open is posted with that tab's repo from the URL, not the first listed repo.","test":"board goal repo tab"},{"rule":"A goal sent with an empty repo parameter is posted with an empty repo.","test":"board goal repo empty"},{"rule":"A goal sent with a repo parameter that does not decode is posted with the raw value.","test":"board goal repo raw"},{"rule":"A goal sent from the All repos tab is posted with the first listed repo, or an empty repo when the list is empty.","test":"board goal repo all"}]}
]
```

### t1

Read first: `DESIGN.md`, `design/project/Board.dc.html`

`src/board.ts`:

- In `pageHtml`, remove the line `'<select name="repo" aria-label="Repo"></select>',`. Leave the label line and the textarea line as two separate array entries, so the joined page holds `</label>\n<textarea id="intake-idea"` (the label line ends in `</label>`, the join adds one `\n`, and the textarea line starts with `<textarea id="intake-idea"`). The form keeps, in this order: the `New goal` title, the hint label, the textarea, the thumbs, `Show the direction`, `Cancel` and the `p.refused`.
- In the script, remove `var intakeSelect = …`, the whole `function fillRepos(repos) { … }`, and the line `if (intakeForm.hidden) fillRepos(reply.repos);` in `listIntakes`. `repoList = reply.repos;` stays, because `nameOf` and the new rule below read it.
- Add one script function, `goalRepo()`, that returns the repo to post:
  - It reads `location.search` each time it is called, when the form is sent, not when the page loads.
  - When the search has a `repo` parameter (match `/[?&]repo=([^&]*)/`), it returns that value through `decodeURIComponent`. An empty value (`?repo=`) is still a present parameter: it returns `''`, never the first listed repo. If the value does not decode (`decodeURIComponent` throws), it returns the raw value, and the daemon refuses it with its reason.
  - When there is no `repo` parameter (the All repos tab), it returns `repoList[0].path` if `repoList` has an entry, and `''` otherwise. The daemon refuses `''` and the form shows that reason as it does today.
  - Do not use `URLSearchParams`: the test rig runs the script in a `vm` context that does not have it.
- The submit handler posts `{ repo: goalRepo(), idea: intakeIdea.value, images: … }`. Nothing else in it changes.

`test/board.test.ts`:

- In `boardRig`, remove `intakeSelect`, its `select` entry in `intakeForm.querySelector`, and its key in the returned object. A test sets the tab through `r.run.location.search`.
- `board new goal`: drop the `<select …>` part from the list. Assert that the page holds no `<select` at all, and that the page contains the exact string `</label>\n<textarea id="intake-idea"`.
- `board intake script`: drop the opening part that checks the picker (`r.intakeSelect.kids …`). Before the first submit, set `r.run.location.search = '?repo=' + encodeURIComponent('C:\\r')`. Keep the `deepEqual` on `{ repo: 'C:\\r', idea: 'a thing' }`.
- `board image new goal`: replace `r.intakeSelect.value = 'C:\r'` with `r.run.location.search = '?repo=' + encodeURIComponent('C:\r')`. Keep the expected bodies.
- New test `board goal repo tab`: set `/intake/list` to repos `[{ path: 'C:\\first', name: 'first' }, { path: 'C:\\r', name: 'r' }]` and call `listIntakes`. With `location.search = '?repo=' + encodeURIComponent('C:\\r')`, a submit posts `repo: 'C:\\r'`. Then with `location.search = '?repo=%2Fr%2Fbeta'`, the next submit posts `repo: '/r/beta'`.
- New test `board goal repo empty`: with the list `[{ path: 'C:\\first', name: 'first' }]` loaded through `listIntakes` and `location.search = '?repo='`, a submit posts `repo: ''`, not `'C:\\first'`.
- New test `board goal repo raw`: with the same one-repo list and `location.search = '?repo=100%'`, a submit posts `repo: '100%'` and does not throw.
- New test `board goal repo all`: with `location.search = ''` and the list `[{ path: 'C:\\a', name: 'a' }, { path: 'C:\\b', name: 'b' }]` loaded through `listIntakes`, a submit posts `repo: 'C:\\a'`. With an empty repo list loaded, a submit posts `repo: ''`. When the reply is `{ ok: false, reason: 'not a listed repo: ' }`, the form shows that reason.

`design/project/Board.dc.html`: the task opens this file and checks its New goal form and `addIntake`. The form already has no dropdown, and `addIntake` already sends to the open tab's repo, or to the first repo on All repos. Leave the file unchanged unless it shows a repo picker, and say in the hand-over which of the two it was.

## Checkpoints

```json
[
  {"id":"c1","title":"The New goal form has no repo dropdown and sends each goal to the open tab's repo","delivers":"The New goal form shows only the hint, the idea field and the buttons. A goal sent from a repo tab lands as an intake for that repo, and a goal sent from All repos lands as an intake for the first listed repo.","use":["node","bin/selfwind.ts","version"],"status":"done","commit":"604dc4c8594188f4f604217a12158e1e8de28582","evidence":"2026-12-06T06:50:23.305Z: 5 of 5 criteria proved. Tokens 5597754, wall clock 139340 s, human touches 1. Levels: t1 haiku/high, reviewer sonnet/medium."}
]
```

## How it runs

There is one checkpoint with one task. The form markup, the submit script, the test rig and the tests all change together, so splitting them would only make two tasks wait on each other.

Nothing changes on the server: `/intake/new` already takes a repo path and refuses an unlisted or empty one with a reason, and the form already shows that reason. The repo tabs already set `?repo=<path>` in the URL, and All repos links to `/`. So the page only has to read the URL when the form is sent.

The task runs all of `test/board.test.ts` in full, not only the tests whose names match `board`, because the rig it edits is shared by other tests in that file. It also runs `npm test` before it hands over, so `test/plans-record.test.ts` is covered. The checkpoint's `use` starts the real entry point, `bin/selfwind.ts`, to show the program still starts after the change. This plan names no manual action.

## The proof

```json
[
  {"id":"goal-form-no-select","task":"t1","claim":"The New goal form holds no repo dropdown: the hint label is followed directly by the idea field.","test":["node","--test","--test-name-pattern","board new goal","test/board.test.ts"],"mutation":{"file":"src/board.ts","intent":"Put the line '<select name=\"repo\" aria-label=\"Repo\"></select>', back into the form markup.","find":"<textarea id=\"intake-idea\" name=\"idea\" rows=\"4\">","replace":"<select name=\"repo\" aria-label=\"Repo\"></select><textarea id=\"intake-idea\" name=\"idea\" rows=\"4\">"},"status":"passed","evidence":"2026-12-04T16:38:21.547Z test 151 ms, changed run exit 1"},
  {"id":"goal-repo-tab","task":"t1","claim":"A goal sent while a repo tab is open is posted to /intake/new with that tab's repo from the URL, not the first listed repo.","test":["node","--test","--test-name-pattern","board goal repo tab","test/board.test.ts"],"mutation":{"file":"src/board.ts","intent":"Make goalRepo ignore the repo parameter of the URL and always return the first listed repo.","find":"var m = /[?&]repo=([^&]*)/.exec(location.search);","replace":"var m = null;"},"status":"passed","evidence":"2026-12-04T16:38:21.861Z test 150 ms, changed run exit 1"},
  {"id":"goal-repo-empty","task":"t1","claim":"A goal sent with an empty repo parameter in the URL is posted with an empty repo, not the first listed repo.","test":["node","--test","--test-name-pattern","board goal repo empty","test/board.test.ts"],"mutation":{"file":"src/board.ts","intent":"Make goalRepo treat an empty repo parameter as missing, so it returns the first listed repo.","find":"if (m) {","replace":"if (m && m[1].length > 0) {"},"status":"passed","evidence":"2026-12-04T16:38:22.177Z test 152 ms, changed run exit 1"},
  {"id":"goal-repo-raw","task":"t1","claim":"A goal sent with a repo parameter that does not decode is posted with the raw parameter value.","test":["node","--test","--test-name-pattern","board goal repo raw","test/board.test.ts"],"mutation":{"file":"src/board.ts","intent":"Make goalRepo return '' instead of the raw value when decodeURIComponent throws.","find":"return m[1];","replace":"return m[1].slice(0, 0);"},"status":"passed","evidence":"2026-12-04T16:38:22.489Z test 157 ms, changed run exit 1"},
  {"id":"goal-repo-all","task":"t1","claim":"A goal sent from the All repos tab is posted to /intake/new with the first listed repo.","test":["node","--test","--test-name-pattern","board goal repo all","test/board.test.ts"],"mutation":{"file":"src/board.ts","intent":"Make goalRepo return '' instead of the first listed repo when the URL has no repo parameter.","find":"repoList.length > 0 ? repoList[0].path","replace":"repoList.length > 0 ? repoList[0].path.slice(0, 0)"},"status":"passed","evidence":"2026-12-04T16:38:22.796Z test 152 ms, changed run exit 1"}
]
```

`find` and `replace` hold the lines of the earlier run. The builder keeps them if they still match one line, and otherwise picks the one line that does each intent.

## Review and hand over

The reviewer gets the records and the diff, and answers:

- Does each test really test its claim, and does each pin match its intent and change behaviour?
- Is `fillRepos` gone, with no code left that reads a `select` in the form, and does `npm test` pass in full, with the output shown?
- Does `goalRepo` read `location.search` when the form is sent and use no `URLSearchParams`, and do the repo tabs, the Add repo flow and the server side of `/intake/new` stay unchanged?
- Did the task open `design/project/Board.dc.html`, and is it unchanged, with the reason stated?
- Is `plans/0035-board-part-3-of-5-new-goal-from-the-page.md` unchanged, as this plan requires, and does `npm test` pass with its existing `## Replaced` record for `board-new-goal`?
