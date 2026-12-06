# Remove the repo dropdown from the New goal form and send each goal to the open tab's repo

## Goal

The New goal form on the board (`src/board.ts`) has a plain `<select name="repo">` next to the idea field, filled by `fillRepos`. The owner finds it ugly and does not need it, because the repo tabs at the top of the board already choose the repo. This plan removes the select, `fillRepos` and `intakeSelect`. The form then posts to `/intake/new` with the repo of the open tab, read from the `repo` query parameter of the board URL. On the All repos tab, where the URL has no `repo` parameter or an empty one, the goal goes to the first repo of the list that `/intake/list` returns. That is the prototype's rule in `design/project/Board.dc.html` (line 408: `s.repo === 'all' ? 'selfwind' : s.repo`, where `selfwind` is the first repo). The repo tabs, the Add repo flow, the server side of `/intake/new`, button labels and other differences from the prototype stay as they are. The earlier build of this goal was reverted because `test/board-language.test.ts` line 167 still required exactly one `<select` on the page, so main went red. This plan changes that line in the same commit that removes the select. The work comes in two smaller slices. c1 changes where the goal goes. c2 removes the dropdown. The goal is done when the New goal form shows only the hint, the idea field, the thumbnails and the buttons, a goal sent from a repo tab lands as an intake for that repo, a goal sent from All repos lands in the first listed repo, and `npm test` passes.

## Read first

- `src/board.ts`:
  - line 531: `var intakeSelect = intakeForm.querySelector('select');`
  - line 547: `var repoList = [];`
  - lines 846–849: `nameOf`
  - lines 859–866: `fillRepos`
  - lines 1237–1244: `listIntakes`, which sets `repoList = reply.repos;` and calls `fillRepos` while the form is hidden
  - lines 1263–1283: the submit handler. Line 1267 posts `{ repo: intakeSelect.value, idea: …, images: … }`.
  - line 1364: how a repo tab's URL is built: `'/?repo=' + encodeURIComponent(path)`
  - lines 1409–1416: the New goal form markup, with the select on line 1411
- `test/board.test.ts`:
  - `boardRig` (line 389), with its fake `location: { search: '' }` at line 534 and `intakeSelect` at lines 442 and 446
  - `board new goal` (line 1020)
  - `board intake script` (line 1052)
  - `board image new goal: …` (line 2356)
- `test/board-language.test.ts` lines 165–167: the assertion that the page holds exactly one `<select`. This is why the earlier build was reverted.
- `design/project/Board.dc.html` lines 78–85: the prototype's New goal panel, which has no select. Line 408 holds the All repos rule.

Pinned lines:

- `board-image-new-goal` of `plans/0050-paste-images-on-the-board-the-owner.md` pins `idea: intakeIdea.value, images: images.length > 0 ? images : undefined })` in `src/board.ts`. t1 changes only the `repo: intakeSelect.value` part before that text on line 1267, so the pinned text still stands exactly once. No Replaced entry is needed.
- `board-language-page` of `plans/0056-show-fixed-labels-buttons.md` pins `` `<html lang="${language}">`, `` in `src/board.ts`. This plan does not touch that line. t2 changes line 167 of the test of that criterion, which is not a pinned line, and the test keeps its name. No Replaced entry is needed.

## Tasks

```json
[
  {"id":"t1","checkpoint":"c1","title":"The New goal form posts the repo of the open tab","owns":["src/board.ts","test/board.test.ts"],"waits":[],"why":"","rules":[{"rule":"From a repo tab, the New goal form posts the repo named by the repo query parameter of the board URL to /intake/new, whatever the select holds.","test":"board intake tab repo: from a repo tab the New goal form posts the repo named by the repo query parameter"},{"rule":"From the All repos tab, a URL with no repo parameter or an empty one, the New goal form posts the first repo of the intake list, and an empty repo when the list is empty.","test":"board intake all repos: from the All repos tab the New goal form posts the first listed repo"}]},
  {"id":"t2","checkpoint":"c2","title":"The New goal form has no repo dropdown","owns":["src/board.ts","test/board.test.ts","test/board-language.test.ts","design/project/Board.dc.html"],"waits":[],"why":"","rules":[{"rule":"The New goal form holds the hint, the idea field, the thumbnails, the two buttons and the refusal line, and the page holds no select.","test":"board new goal"},{"rule":"The board page holds no select element at all; the language picker is buttons.","test":"board language page: the page carries its language, its word list and the picker"}]}
]
```

### t1

Change `src/board.ts`, in the page script:

- Add, right after `nameOf`:
  ```
  function tabRepo() {
    var picked = new URLSearchParams(location.search).get('repo');
    if (picked !== null && picked !== '') return picked;
    return repoList.length > 0 ? repoList[0].path : '';
  }
  ```
- In the submit handler, `repo: intakeSelect.value` becomes `repo: tabRepo()`. Leave the rest of that line exactly as it is: `idea: intakeIdea.value, images: images.length > 0 ? images : undefined })` is pinned.
- Keep the select, `intakeSelect` and `fillRepos` in this checkpoint. c2 removes them.

Change `test/board.test.ts`:

- `boardRig` becomes `function boardRig(search = ''): any`. Its context gets `location: { search }` and `URLSearchParams` (the Node global), because `vm.runInNewContext` has no `URLSearchParams` of its own. Every existing call stays `boardRig()`.
- New test `board intake tab repo: from a repo tab the New goal form posts the repo named by the repo query parameter`:
  - Use `boardRig('?repo=' + encodeURIComponent('C:\\b'))`.
  - Set `/intake/list` to `{ ok: true, repos: [{ path: 'C:\\a', name: 'a' }, { path: 'C:\\b', name: 'b' }], intakes: [] }`, call `r.run.listIntakes()` and `settle()`.
  - Open the form with `newGoal`, set `r.intakeSelect.value = 'C:\\a'` and the idea `'a thing'`, and submit.
  - The body of the `/intake/new` post deep-equals `{ repo: 'C:\\b', idea: 'a thing' }`.
- New test `board intake all repos: from the All repos tab the New goal form posts the first listed repo`:
  - With `boardRig()`, the same two-repo list and `listIntakes`, a submit posts `repo: 'C:\\a'`.
  - With `boardRig('?repo=')`, it also posts `'C:\\a'`.
  - With `boardRig()` and the default list (`repos: []`), it posts `repo: ''`. The fake refusal `{ ok: false, reason: 'not a listed repo: ' }` then shows in `intakeRefused`.
- `board image new goal: …` today relies on the select. Build its rig with `boardRig('?repo=' + encodeURIComponent('C:\\r'))` and expect `repo: 'C:\\r'` in both posts. `board intake script` keeps passing as it is: it lists `C:\\r` first and has no `repo` parameter.

### t2

Read first: `DESIGN.md`, `design/project/Board.dc.html` (the New goal panel, lines 78–85).

The prototype's New goal panel already has no select, so the artboard needs no change. Check that it holds no `<select` and leave it as it is.

Change `src/board.ts`:

- Remove the markup line `'<select name="repo" aria-label="Repo"></select>',` from `pageHtml`.
- Remove `var intakeSelect = intakeForm.querySelector('select');`.
- Remove the whole `fillRepos` function.
- In `listIntakes`, remove `if (intakeForm.hidden) fillRepos(reply.repos);`. Keep `repoList = reply.repos;`, because `tabRepo` and `nameOf` read it.
- Leave the form's first line, the textarea line, the thumbs and the buttons as they are.

Change `test/board.test.ts`:

- In `boardRig`, remove `intakeSelect`: its node, its `select` key in `intakeForm.querySelector` and its entry in the returned object. Remove every `r.intakeSelect.value = …` line in the tests.
- `board new goal`:
  - Drop the select from the parts list.
  - Assert `page.includes('<select')` is `false`.
  - Assert that the line right after the form's first line (`<form id="intake-form" hidden><h2 …>New goal</h2><label class="hint" for="intake-idea">…</label>`) starts with `<textarea id="intake-idea"`.
- `board intake script`: its first block ("The repo list fills the picker…") no longer checks options. It keeps only the check that `intakeSection` stays hidden after `listIntakes`.

Change `test/board-language.test.ts` lines 165–167:

- The comment becomes `// The picker is buttons, and the page holds no select: plan 0054 removed the intake's repo list.`
- The assertion becomes `assert.equal(nl.split('<select').length - 1, 0);`.

## Checkpoints

```json
[
  {"id":"c1","title":"A new goal goes to the repo of the open tab","delivers":"Show the direction on the New goal form posts the repo named by the board URL's repo parameter, and on the All repos tab the first listed repo; the select still shows but no longer decides.","use":["node","-e","const fs=require('fs'),os=require('os'),path=require('path'),cp=require('child_process'),url=require('url');const bin=path.resolve('bin/selfwind.ts');const dir=fs.mkdtempSync(path.join(os.tmpdir(),'selfwind-goal-c1-'));const env={...process.env,HOME:dir,USERPROFILE:dir};cp.spawnSync('git',['init','-q'],{cwd:dir,env:env,timeout:20000});const r=cp.spawnSync(process.execPath,[bin,'status'],{cwd:dir,env:env,encoding:'utf8',timeout:30000});fs.rmSync(dir,{recursive:true,force:true,maxRetries:10,retryDelay:200});const out=String(r.stdout).trim();console.log(out);if(r.status!==0||out!=='no plans'){console.error(r.status,r.error?String(r.error):'',r.stderr);process.exit(1);}import(url.pathToFileURL(path.resolve('src/board.ts')).href).then(function(m){const p=m.pageHtml('tok');const ok=p.includes('function tabRepo()')&&p.includes('repo: tabRepo()');console.log(ok?'the New goal form posts the repo of the open tab':'the New goal form does not post the repo of the open tab');process.exit(ok?0:1);},function(e){console.error(String(e));process.exit(1);});"],"status":"done","commit":"04deeb9727ff50ce3b281c8dc5b4fd2aad39fa99","evidence":"2026-12-06T08:05:37.338Z: 2 of 2 criteria proved. Tokens 6068690, wall clock 143854 s, human touches 1. Levels: t1 haiku/low, reviewer haiku/high."},
  {"id":"c2","title":"The New goal form has no repo dropdown","delivers":"The New goal form shows only the hint, the idea field, the thumbnails and the buttons, the page holds no select, and goals still go to the open tab's repo.","use":["node","-e","const fs=require('fs'),os=require('os'),path=require('path'),cp=require('child_process'),url=require('url');const bin=path.resolve('bin/selfwind.ts');const dir=fs.mkdtempSync(path.join(os.tmpdir(),'selfwind-goal-c2-'));const env={...process.env,HOME:dir,USERPROFILE:dir};cp.spawnSync('git',['init','-q'],{cwd:dir,env:env,timeout:20000});const r=cp.spawnSync(process.execPath,[bin,'status'],{cwd:dir,env:env,encoding:'utf8',timeout:30000});fs.rmSync(dir,{recursive:true,force:true,maxRetries:10,retryDelay:200});const out=String(r.stdout).trim();console.log(out);if(r.status!==0||out!=='no plans'){console.error(r.status,r.error?String(r.error):'',r.stderr);process.exit(1);}import(url.pathToFileURL(path.resolve('src/board.ts')).href).then(function(m){const p=m.pageHtml('tok');const ok=!p.includes('<select')&&!p.includes('fillRepos')&&p.includes('intake-idea')&&p.includes('repo: tabRepo()');console.log(ok?'New goal form: hint, idea field and buttons, no dropdown':'the New goal form still has a dropdown');process.exit(ok?0:1);},function(e){console.error(String(e));process.exit(1);});"],"status":"done","commit":"5da5738de3186e532f4c3b69f983d1052c56e680","evidence":"2026-12-06T08:39:40.521Z: 2 of 2 criteria proved. Tokens 720019, wall clock 2042 s, human touches 1. Levels: t2 sonnet/medium, reviewer sonnet/high."}
]
```

## How it runs

There are two checkpoints, each with one task. Each slice is small, and only c2 touches the markup and the old select test. c1 runs first, and c2 builds on its `tabRepo`. No step needs the human, so the plan names no manual action.

Each `use` command runs `selfwind status` through `bin/selfwind.ts` in a new git repo with a home of its own and expects `no plans`. Then it loads the real `pageHtml` from `src/board.ts` and checks the page that the board serves. Every child process has a time limit, and the command ends with `process.exit`, so it ends on its own. That was the lesson of the reverted run. The board server itself has no command that ends on its own.

Decisions:

- **All repos tab:** the goal goes to the first repo of the list that `/intake/list` returns, as in the prototype. Before that list arrives, or when no repo is listed, the post carries an empty repo, and the daemon's refusal shows in the form.
- **Root cause of the revert:** the earlier build removed the select but left `test/board-language.test.ts` line 167 requiring exactly one. t2 owns that file and changes the line in the same commit as the removal.
- `board quiet` and `use check ends` also failed in that run. They were flaky and are not touched here. Plan 0094 fixed `board quiet`.

## The proof

```json
[
  {"id":"intake-tab-repo","task":"t1","claim":"From a repo tab the New goal form posts the repo named by the URL's repo parameter.","test":["node","--test","--test-name-pattern","board intake tab repo:","test/board.test.ts"],"mutation":{"file":"src/board.ts","intent":"Make tabRepo skip the repo query parameter, so it always returns the first listed repo.","find":"if (picked !== null && picked !== '') return picked;","replace":"if (false && picked !== null && picked !== '') return picked;"},"status":"passed","evidence":"2026-12-06T08:04:54.895Z test 169 ms, changed run exit 1"},
  {"id":"intake-all-repos","task":"t1","claim":"From the All repos tab the New goal form posts the first listed repo.","test":["node","--test","--test-name-pattern","board intake all repos:","test/board.test.ts"],"mutation":{"file":"src/board.ts","intent":"Make tabRepo return an empty string instead of the first listed repo when the URL names no repo.","find":"return repoList.length > 0 ? repoList[0].path : '';","replace":"return '';"},"status":"passed","evidence":"2026-12-06T08:04:56.282Z test 394 ms, changed run exit 1"},
  {"id":"new-goal-no-select","task":"t2","claim":"The New goal form has no repo dropdown.","test":["node","--test","--test-name-pattern","board new goal","test/board.test.ts"],"mutation":{"file":"src/board.ts","intent":"Put <select name=\"repo\" aria-label=\"Repo\"></select> back in front of the textarea on the textarea line of pageHtml.","find":"    '<textarea id=\"intake-idea\" name=\"idea\" rows=\"4\"></textarea><div id=\"intake-thumbs\"","replace":"    '<select name=\"repo\" aria-label=\"Repo\"></select><textarea id=\"intake-idea\" name=\"idea\" rows=\"4\"></textarea><div id=\"intake-thumbs\""},"status":"passed","evidence":"2026-12-06T08:39:28.440Z test 206 ms, changed run exit 1"},
  {"id":"page-no-select","task":"t2","claim":"The board page holds no select element.","test":["node","--test","--test-name-pattern","board language page:","test/board-language.test.ts"],"mutation":{"file":"src/board.ts","intent":"Add <select hidden></select> to the end of the Add a repo title line in pageHtml.","find":"'<h2 class=\"panel-title\">Add a repo</h2>',","replace":"'<h2 class=\"panel-title\">Add a repo</h2><select hidden></select>',"},"status":"passed","evidence":"2026-12-06T08:39:29.090Z test 317 ms, changed run exit 1"}
]
```

## Review and hand over

- The page holds no `<select`, and `intakeSelect` and `fillRepos` no longer appear in `src/board.ts` or `test/board.test.ts`.
- `test/board-language.test.ts` expects zero selects, and its test name is unchanged.
- The pinned text `idea: intakeIdea.value, images: images.length > 0 ? images : undefined })` and `` `<html lang="${language}">`, `` each still stand exactly once in `src/board.ts`.
- The repo tabs, the Add repo flow, `/intake/new` on the server and the button labels are unchanged. `design/project/Board.dc.html` is unchanged, and it holds no select.
- `npm test` passes on the plan branch.
