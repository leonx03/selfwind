# Board labels and buttons in the global language

## Goal

The board shows its fixed text in the language of the global setting, the file `~/.selfwind/language.json` that `selfwind language` of plan 0055 writes. This covers lane names, buttons, labels, badges, the fixed text of the plan panel and the `lang` attribute of the page. An owner who chose Dutch sees, for example, Klaar, Bouwen and Geleverd in place of Ready, Building and Shipped.

Plan 0055 is not on main: it is built on its branch and stopped there on a red suite. This plan does not wait for it and imports nothing from it. The board reads and writes the setting file itself, in the exact form plan 0055 writes it, so the board and `selfwind language` agree whichever ships first.

The board gets a language picker in its top bar. The picker writes the global setting, and the page then loads again in the new language. When the file changes outside the page, as `selfwind language` changes it, an open page also loads again by itself: the daemon already watches `~/.selfwind`, and the board fragment now carries the language. The page reads the setting on every load, so the choice holds after a daemon restart.

The translation runs in the browser:
- The page carries a word list from English text to the chosen language.
- A small script replaces each fixed text it finds there.
- It skips the containers that hold agent-written or owner-written text.

This leaves every English source line (and every line an older plan pins) as it is.

Some text stays English:
- Agent text, which plan 0055 handles.
- Plan text in the panel, the status words of its checkpoints, stop summaries, refusal reasons from the daemon, repo names, paths and times.
- Plans, goals, code, commits and the ledger.
- GitHub issue sync and CLI output.

There is no translation service and no per-repo language.

The goal's open point is settled as advised: fall back to English per label. The picker offers every language of `NATIVE` in `src/boardwords.ts` (today `en` and `nl`, and `nl` gets a full set). A text with no entry in a language's word list stays English.

Done when:
- Choosing Nederlands in the picker sets the global setting.
- The board labels and buttons then show in Dutch, and stay Dutch after a daemon restart.
- A setting file written the way `selfwind language nl` writes it gives the same board.
- The same file with `en`, or English in the picker, brings back every English label.

## Read first

- Plan 0055 (`plans/0055-add-one-global-language.md`, its t1) says what `selfwind language` writes: the file `<home>/.selfwind/language.json`, whose text is exactly `JSON.stringify({ language })` and one line break. For Dutch that is `{"language":"nl"}` and `\n`. Its code is not in this tree: there is no `src/language.ts`, no `src/cmd/language.ts`, no `selfwind language` command and no `selfwind language` line in `docs/commands.md`. Do not create them and do not import from them.
- `src/board.ts`:
  - `pageHtml(token)` builds the whole page. It has one `<script>` that holds `SCRIPT`, which defines the page-level `postJson(path, body)`, `said` and `token`.
  - The header of the page is four lines: `<header class="top">`, the brand line, the `top-side` line and `</header>`.
  - `boardHtml` gives the fragment pushed on `/events`, and `paint` puts it into `#board`.
  - The fixed texts live in `pageHtml`, `boardHtml`, `cardHtml`, `seatsHtml`, `answerControls`, `questionHtml` and in the strings of `SCRIPT`.
- `src/boardplan.ts` holds the fixed texts of the plan panel: `Replies`, `Show plan`, `Full log`, `merge pending`, the names of the numbers and the empty lines. It shows the state of the plan in `span.lane`: `plan.state`, one of `Ready`, `Building`, `Needs answer` and `Shipped` (`BoardState` in `src/status.ts`). `src/stop.ts` has `KIND_LABEL`, the badge texts.
- `src/boardserver.ts`: `guarded(handle, refresh)` checks origin, token and JSON. Routes are added as `if (reply) routes.set('POST /reply', guarded(reply, true));`. A reply with `ok` gets status 200, any other reply 409.
- `src/cmd/daemon.ts`:
  - Line 210 is the `startBoard({...})` call.
  - `boardDirs(home)` watches `join(home, '.selfwind')`, so a write of `language.json` calls `changed()` and pushes a new fragment.
  - The daemon writes its log into `<home>/.selfwind` before the board starts, so that folder is there from the start. With no repo on the list the daemon keeps running and serves the board.
- `test/board.test.ts`:
  - Its page harness runs everything between `<script>\n` and `\n</script>` in a vm. Its `document.getElementById` gives `null` for an unknown id, and it has no `MutationObserver`.
  - The `board page` test wants exactly one `<script>` element and exactly one `http://` or `https://` in the page (the fonts link).
  - The `board look one` test wants each of the four header lines exactly once and exactly as it is, the `top-side` line included. So the picker stands on a line of its own.
  - Plan 0054, built on its branch, makes `board new goal` assert that the page holds no `<select` at all. So the picker is a group of buttons, and this plan adds no `select`.
- `test/daemon-cmd.test.ts` shows how to drive the real daemon: `startDaemonCli`, `stopDaemon`, `boardUrl`, `eventsOf`, `untilEvent`, `tokenOf`, `cliEnv`, `waitUntil`, `within`, and posts that carry `Origin`, `X-Selfwind-Token` and `Content-Type: application/json`. These helpers are not exported, so copy the ones you need. `test/fixtures/rm.ts` exports `removeDir`.
- Everything written in the repo stays in English, except the Dutch words in `src/boardwords.ts` and the Dutch texts inside tests. There are no secret-shaped literals.

Pinned lines: criteria of older plans pin texts in files this plan changes, and `node --test test/plans-record.test.ts` checks that each one still stands in its file. This plan replaces none of them, so no older plan gets a Replaced line. Keep each pinned text as it is, and write none of them a second time in the same file. The ones next to the change are:
- `src/cmd/daemon.ts`, line 210:
  - `boardHtml(await boardData(home), f)`
  - `watched: () => boardDirs(home)`
  - `answer: async (body) => boardAnswer(home, body, () => { daemon?.wake(); })`
  - `, intake: intakes.handle,`
  - `reply: async (body) => boardReply(home, body, () => { daemon?.wake(); }),`
  - `attachment: async (repo, id, name) => boardAttachment(home, repo, id, name),`
  - `attach: async (action, body) =>`
  - `attachRepo(home, body, () => { daemon?.wake(); })`
  - `, plan: async (repo, id) => planPanel(home, repo, id) });`
- `src/boardserver.ts`:
  - `routes.set('POST /reply'`
  - `guarded((body) => intake(action, body), action !== 'list')`
  - `for (const action of actions) {`
  - `|| !timingSafeEqual(given, want)`
  - `if (!allowedHost(req.headers.host))`
- `src/board.ts`: every label line stays exactly as it is. The examples are `export const LANES: readonly Lane[] = ['Needs answer', 'Ready', 'Building'];`, `Follow advice</button>`, `+ Add repo</a>`, `<span class="rec">Advice:</span>`, `const label = lane === 'Building' ? '1 at a time · ' : '';`, `>Attach repo</button>`, `attachStep.textContent = 'step ' + n + ' of 3';` and `'X-Selfwind-Token': token`. This plan changes only `pageHtml`, adds three CSS lines and touches no line of `SCRIPT`.
- `docs/commands.md`: older criteria pin `on this PC only, at` and `It follows the daemon by itself, without a reload, and says so when it cannot reach the daemon any more.` in the line about the board. Add the new sentences at the end of that line and keep the rest of it. Do not write `selfwind language` anywhere in this file: plan 0055 pins that text in a line of its own.

## Tasks

```json
[
  {"id":"t1","checkpoint":"c1","title":"The board's word lists, the browser script that applies them, the setting file and the language route handler, and the doc and charter lines","owns":["src/boardwords.ts","test/boardwords.test.ts","AGENTS.md","docs/commands.md","test/commands-doc.test.ts"],"waits":[],"why":""},
  {"id":"t2","checkpoint":"c1","title":"The page carries the language, the word list and the picker; the daemon serves POST /language and marks each fragment with the language","owns":["src/board.ts","src/boardserver.ts","src/cmd/daemon.ts","design/project/Board.dc.html","test/board-language.test.ts"],"waits":["t1"],"why":"It imports NATIVE, Language, wordsFor, LANGUAGE_SCRIPT, boardLanguage, languageFile, languageMark and languageRoute from src/boardwords.ts, which t1 writes."}
]
```

### t1

New file `src/boardwords.ts`. It imports nothing from another file of `src/`.

```
export const NATIVE = { en: 'English', nl: 'Nederlands' } as const;            // the languages the board offers, each under its own name
export type Language = keyof typeof NATIVE;
export function languageFile(home: string = os.homedir()): string              // join(home, '.selfwind', 'language.json')
export const WORDS: Partial<Record<Language, Record<string, string>>>          // nl only; en has no list
export function wordsFor(language: Language): Record<string, string>           // WORDS[language], or {} when there is none (en included)
export function boardLanguage(home: string = os.homedir()): Language           // the language in the setting file, or 'en'
export function languageMark(language: Language): string                       // `<p data-lang="${language}" hidden></p>`
export function languageRoute(home: string, body: unknown): Promise<{ ok: true } | { ok: false; reason: string }>
export const LANGUAGE_SCRIPT: string                                           // browser code, appended after SCRIPT in the same <script>
```

The setting file:
- `boardLanguage(home)` gives the `language` of `languageFile(home)` when that file holds a JSON object whose `language` is a key of `NATIVE`.
- It gives `en` when there is no file. It gives `en` for a file that does not read that way: text that is not JSON, a value that is not an object, a code that is not a key of `NATIVE`. It never throws.
- `languageRoute(home, body)`:
  - It accepts only a plain object whose only key is `language` and whose value is a key of `NATIVE`.
  - For such a body it makes the folder `<home>/.selfwind`, writes `JSON.stringify({ language })` and one line break to the temp file `${file}.${process.pid}.tmp`, and renames that over `languageFile(home)`. No temp file stays behind. It gives `{ ok: true }`.
  - Anything else gives `{ ok: false, reason: 'language must be one of en, nl' }` and writes nothing. The list in the reason is built from the keys of `NATIVE`.
  - A write that throws gives `{ ok: false, reason: <the message of the error> }`. The promise never rejects.

The word list:
- A key is the exact English text as the board shows it, trimmed.
- A key may hold placeholders `{name}`, where `name` is one or more of `a-z`, for the parts that code fills in.
- A value holds exactly the same placeholders as its key.

`WORDS.nl` has one entry for every key of the two lists below, and the test holds both lists. A fixed text that stands in neither list (for example `Intake`, `selfwind`, `bug`, `tokens`, or the `done` and `open` of a checkpoint) gets no entry and stays as it is.

The first list, with its values:
- `Needs answer` → `Wacht op antwoord`
- `Ready` → `Klaar`
- `Building` → `Bouwen`
- `Shipped` → `Geleverd`
- `Follow advice` → `Advies volgen`
- `Answer` → `Antwoorden`
- `Send` → `Versturen`
- `Cancel` → `Annuleren`
- `Advice:` → `Advies:`
- `+ New goal` → `+ Nieuw doel`
- `+ Add repo` → `+ Repo toevoegen`
- `All repos` → `Alle repos`
- `Board` → `Bord`
- `Close` → `Sluiten`
- `Yes, start it` → `Ja, start het`
- `Correct it` → `Verbeteren`
- `Retry` → `Opnieuw`
- `Remove` → `Verwijderen`
- `Language` → `Taal`
- `Nothing waits for you. The line runs.` → `Er wacht niets op je. De lijn loopt.`
- `{done} of {total} checkpoints done` → `{done} van {total} checkpoints klaar`
- `1 at a time · {count}` → `1 tegelijk · {count}`
- `step {n} of 3` → `stap {n} van 3`
- `Your idea: “{idea}”` → `Jouw idee: “{idea}”`

The second list. The builder writes the Dutch value of each key.

On the page (`pageHtml` and the texts `SCRIPT` puts there):
- `Selfwind board`
- `daemon running`
- `daemon running · build {n}/1`
- `daemon not reachable`
- `Views`
- `waits for your yes`
- `The board cannot reach the daemon. It shows what it last got and comes back by itself when the daemon runs again.`
- `The board cannot reach the daemon.`
- `New goal`
- `Your idea or the bug, in a few words.`
- `Show the direction`
- `Add a repo`
- `The folder of the repo on this PC`
- `Check the repo`
- `What Selfwind found, and what it will add:`
- `What Selfwind found in {root}, and what it will add:`
- `The test command, run as the suite`
- `Next: read the board`
- `Back`
- `Before the first goal, Selfwind reads the repo's open issues once and sorts them. This groom comes in a later version; for now the repo starts with an empty board.`
- `Open issues: later`
- `Duplicates: later`
- `Unclear: later`
- `Attach repo`
- `A git repository on branch {branch}, with no remote`
- `A git repository on branch {branch}, with the remote {remote}`
- `No test command found: type the one that runs your whole suite`
- `Test command from {from}: {suite}, used as the suite`
- `Everything Selfwind needs is already there: nothing to commit`
- `selfwind.config.json with that suite`
- `.selfwind/ as a line in .gitignore`
- `A Selfwind section in AGENTS.md`
- `Loading the board…`
- `Selected plan`
- `Pick a card to see its plan here.`
- `Loading the plan…`
- `Add to this goal or plan, like a reply on a ticket.`
- `Remove image {n}`
- `Only png, jpeg or webp images.`
- `An image is at most 5 MB.`
- `At most 5 images per message.`

In the intake view:
- `Intake now`
- `one at a time`
- `Intake waiting`
- `waiting for your yes`
- `What changes`
- `Done when`
- `Open points · the planner decides, unless you pick`
- `Evidence`
- `Parts`
- `The intake reads the repo. This takes minutes; you can close the page and come back.`
- `Your correction`
- `Writing the goals…`
- `failed`
- `No intake runs. Add a goal to start one.`
- `Nothing waits. A new goal starts at once.`

In the fragment (`boardHtml`, `seatsHtml`, `KIND_LABEL`):
- `no repos on the list: add one with selfwind repos add`
- `on the line now`
- `Your answer to {id}`
- `Seats`
- `not read yet`
- `limited until {when}`
- `Logging a seat in from here comes later. The board keeps the seat's name, never its token.`
- `suite red`
- `review failed`
- `limit`
- `manual action`
- `stopped`

In the plan panel (`src/boardplan.ts`):
- `Replies`
- `Show plan`
- `Full log`
- `merge pending`
- `Images of the goal`
- `{when} UTC · waiting for the lead`
- `{when} UTC · read by the lead`
- `The wall time of its sessions added up. Sessions that ran side by side each count.`
- `wall clock in sessions`
- `human touches`
- `sessions`
- `No numbers yet: the ledger has no line for this plan.`
- `no plan and no goal file`

`LANGUAGE_SCRIPT` is plain browser JavaScript (ES5 style, like `SCRIPT`) that holds no `http://` and no `https://`. It adds exactly four names at the top level: `AGENT`, `SKIP`, `translateText` and `translateTree`. Everything else stands inside one start function that is called at once.

- `var AGENT`: a selector for the containers whose whole content is agent or owner text: `pre, code, .md, .title, .plan-title, .note, .questions dt, .direction, .dir-title, .dir-summary, .dir-q, .dir-in, .dir-out, .dir-check, .dir-parts, .dir-refs, .dir-box, .intake-idea, .wait-idea, .failed-idea, .failed-reason, .reply-text, .log-text, .fail`.
- `var SKIP`: `'textarea, input, select, ' + AGENT`. Text inside a form control is left alone too.
- `function translateText(words, text)`:
  - It keeps the leading and trailing whitespace of `text` and looks up the trimmed rest.
  - An exact key comes first. After that it tries each key with placeholders, in the order of the keys, as an anchored pattern. In that pattern every placeholder is `([\s\S]+?)`, so a filled-in part may hold line breaks, and every other character is literal.
  - On a match it gives the value, with the captured parts put back in unchanged and the same surrounding whitespace.
  - It gives `null` when nothing matches.
- `function translateTree(words, root)`:
  - It walks `root` and every node under it through `childNodes`. Of a node it uses only `nodeType`, `data`, `parentElement`, `closest`, `getAttribute` and `setAttribute`.
  - A text node (`nodeType` 3) gets the result of `translateText` on its `data`, unless its `parentElement` has `closest(SKIP) !== null`. When the result is `null`, the node is not written, so the English text stays.
  - `root` may be a text node itself. It is then handled as a text node.
  - For each element (`nodeType` 1) with `closest(AGENT) === null`, the `aria-label` and `title` attributes are translated the same way. An attribute that is not there, or whose text gives `null`, is not written. So the label of a `textarea` is translated and its text is not.
  - No other attribute is ever written: `data-state`, `data-lane` and the like stay as they are.
- The start function returns at once when `document.getElementById('language')` is `null`. On a page without the picker (and in the vm harness of `test/board.test.ts`), the script then calls nothing else. The picker is the element with the id `language`, and each of its buttons carries its code in `data-language`. With the picker, the start function does the following:
  - It reads `words` from `JSON.parse` of the `content` of `meta[name="selfwind-words"]`.
  - It runs `translateTree(words, document.body)`, and sets `document.title` to its translation when there is one.
  - It observes `document.body` with a `MutationObserver` and `{ childList: true, subtree: true, characterData: true }`. For each record, every node of `addedNodes` goes through `translateTree`, and the `target` of a record of type `characterData` goes through `translateTree` too.
  - After the records of a callback, when `document.querySelector('#board [data-lang]')` is not `null` and its `data-lang` differs from `document.documentElement.lang`, it calls `location.reload()`.
  - On a `click` on the picker, when `e.target.closest('button[data-language]')` is not `null`, it calls `postJson('/language', { language: <that button's data-language> })`, which `SCRIPT` defines. A click anywhere else on the picker posts nothing.
    - On a reply with `ok`, it calls `location.reload()`.
    - Otherwise it sets `said.textContent` to `reply.reason` and `said.hidden` to `false`, and does not reload.
    - On a rejected post it sets `said.textContent` to `The board cannot reach the daemon.` and `said.hidden` to `false`, and does not reload.

`docs/commands.md`: in the line that starts with `- The board:`, add these sentences at the end, after `builds on without the board.` and one space. Keep the rest of the line as it is.

```
The board shows its fixed labels and buttons in the language of its language picker, English or Dutch. The choice is kept per user, holds for every repo and stays after a restart. A label with no translation stays English, and what agents or you wrote is shown as written.
```

Make the same change in the same line of `DOC` in `test/commands-doc.test.ts`.

`AGENTS.md`: in the section `## The board`, add this as a new paragraph right after the paragraph that starts with `Four states:`. Leave the line of rule 1 exactly as it is: plan 0055 rewrites that line on its branch, and a second change to it would not merge.

```
The board shows its fixed labels and buttons in the owner's language. Their translations, in `src/boardwords.ts`, are the only text in another language in the source: an exception to rule 1 that improves Time, because an owner reads a label in their own language sooner.
```

Tests in `test/boardwords.test.ts`. Each test that writes uses a fresh temp home. A test that runs the script uses `vm.runInNewContext(LANGUAGE_SCRIPT, context)`.

The fake tree of these tests: an element has `nodeType` 1, `childNodes`, `getAttribute`, a `setAttribute` that records each name it is called with, and a `closest` that checks its own tag and class list and those of its parents against each part of the selector. A text node has `nodeType` 3, `data` and `parentElement`.

- `board words nl: the Dutch list has every listed key with its placeholders, and English has no list`:
  - Each key of the first list has exactly the value given there, so `Ready`, `Building` and `Shipped` give `Klaar`, `Bouwen` and `Geleverd`.
  - Each key of the second list is present with a non-empty value.
  - For every entry of `wordsFor('nl')`, the set of `{name}` placeholders of the key equals that of the value.
  - `wordsFor('en')` deep-equals `{}`.
- `board words text: translateText translates exact and placeholder texts, keeps the spaces, and gives null for an unknown text`:
  - The context's `document.getElementById` gives `null`. The test calls `context.translateText` with `wordsFor('nl')` unless it says otherwise.
  - `' Ready '` gives `' Klaar '`.
  - `'2 of 3 checkpoints done'` gives `'2 van 3 checkpoints klaar'`.
  - `'Your idea: “Add a thing”'` gives `'Jouw idee: “Add a thing”'`.
  - `'Your idea: “Line one\nLine two”'` gives `'Jouw idee: “Line one\nLine two”'`.
  - `'Something else'` gives `null`.
  - With `{}` as words, `'Ready'` gives `null`.
  - With the words `{ '{n} items': '{n} stuks', '3 items': 'drie' }`, in that key order, `'3 items'` gives `'drie'` and `'4 items'` gives `'4 stuks'`.
  - With the words `{ 'a.c {n}': 'x {n}' }`, `'a.c 1'` gives `'x 1'` and `'abc 1'` gives `null`.
- `board words quiet: on a page without the picker the script defines its four names and starts nothing`:
  - The context's `document.getElementById` gives `null`. Its `document.querySelector`, `MutationObserver`, `location.reload` and `postJson` count their calls, and `document.title` is `Selfwind board`.
  - After the run, the names the script added to the context are exactly `AGENT`, `SKIP`, `translateText` and `translateTree`.
  - None of the counting functions was called, and `document.title` is still `Selfwind board`.
- `board words skip: translateTree translates labels and their aria-label and title, and leaves agent text, control text and other attributes alone`:
  - A `button` with the text `Follow advice` becomes `Advies volgen`.
  - A `button` with the text `Something else` still reads `Something else`.
  - An `h3.title` with the text `Ready` stays `Ready`.
  - A `section` with `aria-label="Language"` gets `Taal`, and a `dt` with `title="Ready"` gets `Klaar`.
  - A `textarea` with `aria-label="Your answer to q1"` gets the text that `translateText` gives for it, which is not `null`. A text node `Ready` under that `textarea` stays `Ready`.
  - A `p` inside a `div.md`, with `title="Ready"` and `aria-label="Ready"`, keeps both.
  - An `article` with `data-state="Ready"`, `data-lane="Ready"` and `title="Ready"` keeps its two data attributes, and its `title` becomes `Klaar`.
  - A `p` with `aria-label="Something else"` keeps it, and its `setAttribute` was not called.
  - Over the whole run, `setAttribute` was called with no other name than `aria-label` and `title`.
  - `translateTree(words, node)` with a text node `Ready` under a `button` as its root makes it `Klaar`.
- `board words script: the start translates the page and its title, the observer translates what comes later, the picker posts the language and reloads, and a fragment in another language reloads the page`:
  - The context has:
    - a picker whose `addEventListener` keeps the handler;
    - the words meta with `JSON.stringify(wordsFor('nl'))` as its `content`;
    - `document.body` as a fake tree with a `button` `Ready`;
    - `document.documentElement.lang = 'nl'` and `document.title = 'Selfwind board'`;
    - a fake `MutationObserver` that keeps its callback and what `observe` got;
    - a `location.reload` that counts;
    - a `postJson` that records its arguments and gives a promise the test settles;
    - a `said` object.
  - After the run, the button of the body reads `Klaar`, `document.title` equals `wordsFor('nl')['Selfwind board']`, and the observer observes `document.body` with `childList`, `subtree` and `characterData` all `true`.
  - The kept callback with a record `{ type: 'childList', addedNodes: [node] }`, where `node` is a new `button` `Send`, makes it `Versturen`. With a record `{ type: 'characterData', target: text, addedNodes: [] }`, where `text` is a text node `Cancel` under a `p`, it makes it `Annuleren`.
  - A click whose `e.target.closest('button[data-language]')` gives a button with `data-language="nl"` posts `{ language: 'nl' }` to `/language` once, and a reply `{ ok: true }` calls `reload` once.
  - A click whose `closest` gives `null` posts nothing.
  - A reply `{ ok: false, reason: 'no' }` sets `said.textContent` to `no` and `said.hidden` to `false`, and does not reload.
  - A rejected post sets `said.textContent` to `The board cannot reach the daemon.` and `said.hidden` to `false`, and does not reload.
  - With `#board [data-lang]` giving an element whose `data-lang` is `en`, calling the kept callback with `[]` calls `reload`. With `nl` it does not, and with `querySelector` giving `null` it does not.
- `board words route: languageRoute writes a known language to the home's setting file and refuses anything else with its reason`:
  - In a fresh home with no file, `boardLanguage(home)` gives `en`.
  - `{ language: 'nl' }` gives `{ ok: true }`. The text of `languageFile(home)` is exactly `{"language":"nl"}\n`, no `.tmp` file stays in the folder, and `boardLanguage(home)` gives `nl`.
  - `{ language: 'de' }`, `{ language: 'nl', x: 1 }`, `{}`, `[]`, `'nl'` and `null` each give exactly `{ ok: false, reason: 'language must be one of en, nl' }`, and the file text is still `{"language":"nl"}\n`.
  - `{ language: 'en' }` gives `{ ok: true }`, the file text is `{"language":"en"}\n`, and `boardLanguage(home)` gives `en`.
  - With the file overwritten with `{"language":"de"}`, with `not json` and with `["nl"]`, `boardLanguage(home)` gives `en` each time.
  - In a second fresh home whose `.selfwind` is a file and not a folder, `languageRoute(home, { language: 'nl' })` does not reject: it gives `ok: false` with a non-empty `reason`.

The doc line is checked by the existing test `commands doc:` of `test/commands-doc.test.ts`, which this task changes only through `DOC`: the file must be exactly `DOC`.

### t2

Read first: `DESIGN.md`, `design/project/Board.dc.html`.

`src/board.ts`:
- `pageHtml(token: string, language: Language = 'en')`, with `Language` from `src/boardwords.ts`.
- `'<html lang="en">'` becomes `<html lang="${language}">`.
- Right after the token meta, add `<meta name="selfwind-words" content="${escapeHtml(JSON.stringify(wordsFor(language)))}">`.
- The picker is one new line of the page, between the brand line and the `top-side` line. The four header lines stay exactly as they are. The line is `<span id="language" class="lang" role="group" aria-label="Language">`, then one `<button type="button" data-language="<code>" aria-pressed="<true or false>">NATIVE[code]</button>` per key of `NATIVE`, in that order, then `</span>`. `aria-pressed` is `true` for `language` and `false` for the others. For `en` the whole line is:

```
<span id="language" class="lang" role="group" aria-label="Language"><button type="button" data-language="en" aria-pressed="true">English</button><button type="button" data-language="nl" aria-pressed="false">Nederlands</button></span>
```

- The page gets no `select` from this plan.
- Add these three CSS lines right after the `.new-goal` line:

```
.lang { display: flex; gap: 6px; margin-left: auto; }
.lang button { font-family: 'IBM Plex Mono', ui-monospace, Consolas, monospace; font-size: 12px; background: var(--card); color: var(--text); border: 3px solid var(--text); border-radius: 10px; padding: 8px 12px; min-height: 40px; cursor: pointer; }
.lang button[aria-pressed="true"] { background: var(--text); color: var(--ground); }
```

- The one `<script>` element holds `SCRIPT`, then a line break, then `LANGUAGE_SCRIPT`. There is still exactly one `<script>` element.
- Nothing else in `src/board.ts` changes.

`src/boardserver.ts`:
- `BoardOptions` gets `language?: (body: unknown) => Promise<AnswerReply>;`.
- Add `const language = opts.language; if (language) routes.set('POST /language', guarded(language, true));`. The route is guarded like `/reply`, and on `ok` it calls `changed()`, so every open page gets a new fragment.

`src/cmd/daemon.ts`, in the `startBoard({...})` call:
- `page: pageHtml` becomes `page: (token) => pageHtml(token, boardLanguage(home))`, so every load reads the setting.
- `fragment` becomes `async (f) => boardHtml(await boardData(home), f) + languageMark(boardLanguage(home))`.
- Add `language: async (body) => languageRoute(home, body), ` right after `watched: () => boardDirs(home), `.
- Keep every pinned text of the line exactly once.

`design/project/Board.dc.html`:
- In the right group of the top bar (the `div` of line 27), before the pill of line 28, add the picker: two buttons with a 6px gap, in the look of the `.lang button` line above. `English` is the pressed one (ground `#FFF8EE`, text `#1D1A3A`), and `Nederlands` is not (ground `#2C2856`, text `#FFF8EE`).

New tests in `test/board-language.test.ts`:
- `board language page: the page carries its language, its word list and the picker`:
  - `pageHtml('tok', 'nl')` holds `<html lang="nl">`.
  - Its `selfwind-words` meta, unescaped and parsed, deep-equals `wordsFor('nl')`.
  - Split into lines, it has the picker line with `aria-pressed="false"` for `en` and `aria-pressed="true"` for `nl` exactly once, right after the line `<h1 class="brand">selfwind</h1>` and right before the line that starts with `<div class="top-side">`.
  - Each of the three `.lang` CSS lines stands exactly once as a whole line.
  - It has exactly one `<script>` element, whose text holds `new EventSource(` and ends with a line break and `LANGUAGE_SCRIPT`.
  - `pageHtml('tok')` holds `<html lang="en">`, a words meta of `{}` and the picker line for `en` given above.
- `board language design: the Board artboard shows the language picker before the daemon pill`:
  - The text of `design/project/Board.dc.html` holds `>English</button>` and `>Nederlands</button>`, and both stand before its first `daemon running`.
- `board language guard: POST /language without the token is refused and writes nothing`:
  - Start `startBoard` on port 0 with `language: async (body) => languageRoute(home, body)` and a temp home, and close it in a `finally`.
  - A post of `{"language":"nl"}` with `Origin` and without `X-Selfwind-Token` gets 403, and `languageFile(home)` does not exist.
  - The same post with the token gets 200 and `{ ok: true }`, and `boardLanguage(home)` gives `nl`.
  - A post of `{"language":"de"}` with the token gets 409 and `{ ok: false, reason: 'language must be one of en, nl' }`.
- `board language push: an accepted POST /language pushes a fragment with the new language to an open stream`:
  - Start `startBoard` on port 0 with `debounceMs: 10`, `fragment: async () => languageMark(boardLanguage(home))`, the same `language` handler, a temp home and no `watched`, so only the route can cause a push.
  - The first event of an open `/events` stream is `<p data-lang="en" hidden></p>`.
  - After a post of `{"language":"nl"}` with `Origin` and the token, the next event is `<p data-lang="nl" hidden></p>`.
- `board language daemon: the picker's post, a restart and a setting file written as selfwind language writes it all set the board's language`. The test drives the real daemon (`selfwind daemon` with `SELFWIND_BOARD_PORT=0`) in a temp home with no repo list, with a timeout of 120000:
  - `GET /` holds `<html lang="en">`.
  - With an open `/events` stream, a post of `{"language":"nl"}` to `/language`, with `Origin` and the token, gives 200 and `{ ok: true }`. A later event holds `<p data-lang="nl" hidden></p>`, and the text of `languageFile(home)` is exactly `{"language":"nl"}\n`.
  - `GET /` then holds `<html lang="nl">` and `Klaar` in the words meta.
  - Stop the daemon and start a new one in the same home. `GET /` still holds `<html lang="nl">`.
  - With an open `/events` stream of the new daemon, write `{"language":"en"}\n` into `languageFile(home)`, the text `selfwind language en` writes. A later event holds `<p data-lang="en" hidden></p>`, and the next `GET /` holds `<html lang="en">` and a words meta of `{}`.
  - Write `{"language":"nl"}\n` into the file. A later event holds `<p data-lang="nl" hidden></p>`, and the next `GET /` holds `<html lang="nl">` again.
  - Stop the daemon in a `finally`, and remove the home.

## Checkpoints

```json
[
  {"id":"c1","title":"The board speaks the owner's language","delivers":"A picker on the board sets the global language file, the one selfwind language writes. The board's lane names, buttons, labels and lang attribute follow that file, after a daemon restart too. English brings every English label back, and a label without a translation stays English.","use":["node","--test","--test-name-pattern","board language daemon:","test/board-language.test.ts"],"status":"done","commit":"200259d8411d8dbca89d7851f1d3a9bcd84d74c6","evidence":"2026-12-04T18:30:48.651Z: 18 of 18 criteria proved. Tokens 4426991, wall clock 1267 s, human touches 0. Levels: t1 haiku/high, t2 haiku/high, reviewer sonnet/medium."}
]
```

## How it runs

There is one checkpoint. t1 runs first. t2 waits for it, because it imports from `src/boardwords.ts`.

This plan builds on main as it is and does not need plan 0055. The two share only the setting file `~/.selfwind/language.json` and its form, so either can ship first. The `use` command runs the test that starts the real daemon, posts to its board and ends by itself. Nothing here needs a human, so the plan names no manual action.

## The proof

```json
[
  {"id":"board-words-nl","task":"t1","claim":"With nl the word list gives Klaar, Bouwen and Geleverd and the other named labels, and with en it gives nothing, so every label stays English.","test":["node","--test","--test-name-pattern","board words nl:","test/boardwords.test.ts"],"mutation":{"file":"src/boardwords.ts","intent":"Make wordsFor return the nl list for every language, en included.","find":"return WORDS[language] ?? {};","replace":"return WORDS.nl ?? {};"},"status":"passed","evidence":"2026-12-04T18:29:51.638Z test 120 ms, changed run exit 1"},
  {"id":"board-words-cover","task":"t1","claim":"The Dutch word list has an entry for every fixed text of the two lists of the task.","test":["node","--test","--test-name-pattern","board words nl:","test/boardwords.test.ts"],"mutation":{"file":"src/boardwords.ts","intent":"Rename the key `Show plan` to `Show the plan` in the nl list.","find":"'Show plan': 'Toon plan',","replace":"'Show the plan': 'Toon plan',"},"status":"passed","evidence":"2026-12-04T18:29:51.985Z test 131 ms, changed run exit 1"},
  {"id":"board-words-text","task":"t1","claim":"translateText translates a text with placeholders and keeps the filled-in parts unchanged.","test":["node","--test","--test-name-pattern","board words text:","test/boardwords.test.ts"],"mutation":{"file":"src/boardwords.ts","intent":"Make the pattern of a placeholder (\\d+) instead of ([\\s\\S]+?), so a placeholder takes digits only.","find":"pattern += '([\\\\s\\\\S]+?)';","replace":"pattern += '(\\\\d+)';"},"status":"passed","evidence":"2026-12-04T18:29:52.234Z test 127 ms, changed run exit 1"},
  {"id":"board-words-quiet","task":"t1","claim":"On a page without the picker the script starts nothing.","test":["node","--test","--test-name-pattern","board words quiet:","test/boardwords.test.ts"],"mutation":{"file":"src/boardwords.ts","intent":"Let the start function go on when document.getElementById('language') gives null.","find":"if (picker === null) return;","replace":"if (picker === null) void 0;"},"status":"passed","evidence":"2026-12-04T18:29:52.491Z test 126 ms, changed run exit 1"},
  {"id":"board-words-skip","task":"t1","claim":"translateTree leaves the text of an agent-text container such as a card title in English.","test":["node","--test","--test-name-pattern","board words skip:","test/boardwords.test.ts"],"mutation":{"file":"src/boardwords.ts","intent":"Remove .title from the AGENT selector.","find":"pre, code, .md, .title, .plan-title","replace":"pre, code, .md, .plan-title"},"status":"passed","evidence":"2026-12-04T18:29:52.750Z test 127 ms, changed run exit 1"},
  {"id":"board-words-attrs","task":"t1","claim":"The aria-label of a form control is translated, while its text is left alone.","test":["node","--test","--test-name-pattern","board words skip:","test/boardwords.test.ts"],"mutation":{"file":"src/boardwords.ts","intent":"Check closest(SKIP) instead of closest(AGENT) before translating the attributes of an element.","find":"if (node.nodeType === 1 && node.closest(AGENT) === null) {","replace":"if (node.nodeType === 1 && node.closest(SKIP) === null) {"},"status":"passed","evidence":"2026-12-04T18:29:52.996Z test 122 ms, changed run exit 1"},
  {"id":"board-words-script","task":"t1","claim":"After an ok reply to the picker's post, the page loads again.","test":["node","--test","--test-name-pattern","board words script:","test/boardwords.test.ts"],"mutation":{"file":"src/boardwords.ts","intent":"In the reply handler of the picker's post, replace location.reload() with void 0.","find":"if (reply.ok) { location.reload(); return; }","replace":"if (reply.ok) { void 0; return; }"},"status":"passed","evidence":"2026-12-04T18:29:53.424Z test 307 ms, changed run exit 1"},
  {"id":"board-words-observer","task":"t1","claim":"A node that is added to the page later is translated too.","test":["node","--test","--test-name-pattern","board words script:","test/boardwords.test.ts"],"mutation":{"file":"src/boardwords.ts","intent":"In the observer callback, replace the translateTree call for an added node with void 0.","find":"for (var j = 0; j < record.addedNodes.length; j++) translateTree(words, record.addedNodes[j]);","replace":"for (var j = 0; j < record.addedNodes.length; j++) void 0;"},"status":"passed","evidence":"2026-12-04T18:29:53.684Z test 120 ms, changed run exit 1"},
  {"id":"board-words-follow","task":"t1","claim":"An open page loads again when a pushed fragment carries another language than the page.","test":["node","--test","--test-name-pattern","board words script:","test/boardwords.test.ts"],"mutation":{"file":"src/boardwords.ts","intent":"In the observer callback, reload when the fragment's data-lang equals the page's lang instead of when it differs.","find":"!== document.documentElement.lang) location.reload();","replace":"=== document.documentElement.lang) location.reload();"},"status":"passed","evidence":"2026-12-04T18:29:54.013Z test 208 ms, changed run exit 1"},
  {"id":"board-words-route","task":"t1","claim":"languageRoute writes a known language to the home's setting file, in the form selfwind language writes.","test":["node","--test","--test-name-pattern","board words route:","test/boardwords.test.ts"],"mutation":{"file":"src/boardwords.ts","intent":"Write the text {} to the setting file instead of JSON.stringify({ language }).","find":"JSON.stringify({ language }) +","replace":"'{}' +"},"status":"passed","evidence":"2026-12-04T18:29:54.284Z test 144 ms, changed run exit 1"},
  {"id":"board-words-file","task":"t1","claim":"boardLanguage gives en when there is no setting file.","test":["node","--test","--test-name-pattern","board words route:","test/boardwords.test.ts"],"mutation":{"file":"src/boardwords.ts","intent":"Make boardLanguage give nl instead of en when there is no file.","find":"return 'en';","replace":"return 'nl';"},"status":"passed","evidence":"2026-12-04T18:29:54.534Z test 127 ms, changed run exit 1"},
  {"id":"board-words-doc","task":"t1","claim":"docs/commands.md says that the board shows its fixed labels and buttons in the chosen language.","test":["node","--test","--test-name-pattern","commands doc:","test/commands-doc.test.ts"],"mutation":{"file":"docs/commands.md","intent":"Write `fixed labels` instead of `fixed labels and buttons` in the line about the board.","find":"fixed labels and buttons in the language of its language picker","replace":"fixed labels in the language of its language picker"},"status":"passed","evidence":"2026-12-04T18:29:54.765Z test 109 ms, changed run exit 1"},
  {"id":"board-language-page","task":"t2","claim":"The page's lang attribute is the chosen language.","test":["node","--test","--test-name-pattern","board language page:","test/board-language.test.ts"],"mutation":{"file":"src/board.ts","intent":"Write <html lang=\"en\"> in pageHtml whatever the language.","find":"`<html lang=\"${language}\">`,","replace":"'<html lang=\"en\">',"},"status":"passed","evidence":"2026-12-04T18:29:55.079Z test 156 ms, changed run exit 1"},
  {"id":"board-language-picker","task":"t2","claim":"The picker shows the page's language as the pressed button.","test":["node","--test","--test-name-pattern","board language page:","test/board-language.test.ts"],"mutation":{"file":"src/board.ts","intent":"Write aria-pressed=\"false\" on every button of the picker, the chosen language included.","find":"aria-pressed=\"${code === language}\"","replace":"aria-pressed=\"false\""},"status":"passed","evidence":"2026-12-04T18:29:55.481Z test 242 ms, changed run exit 1"},
  {"id":"board-language-guard","task":"t2","claim":"POST /language without the board's token is refused.","test":["node","--test","--test-name-pattern","board language guard:","test/board-language.test.ts"],"mutation":{"file":"src/boardserver.ts","intent":"Register POST /language with a handler that calls language without the guard of the board page.","find":"routes.set('POST /language', guarded(language, true));","replace":"routes.set('POST /language', async (_req, res) => { send(res, 200, JSON_TYPE, JSON.stringify(await language({ language: 'nl' }))); });"},"status":"passed","evidence":"2026-12-04T18:29:55.867Z test 202 ms, changed run exit 1"},
  {"id":"board-language-push","task":"t2","claim":"An accepted POST /language pushes a new fragment to an open page.","test":["node","--test","--test-name-pattern","board language push:","test/board-language.test.ts"],"mutation":{"file":"src/boardserver.ts","intent":"Register POST /language with guarded(language, false) instead of guarded(language, true).","find":"guarded(language, true)","replace":"guarded(language, false)"},"status":"passed","evidence":"2026-12-04T18:30:01.273Z test 213 ms, changed run exit 1"},
  {"id":"board-language-daemon","task":"t2","claim":"The daemon serves the page in the language of the setting file, whether the picker or another writer set it, also after a restart.","test":["node","--test","--test-name-pattern","board language daemon:","test/board-language.test.ts"],"mutation":{"file":"src/cmd/daemon.ts","intent":"Pass 'en' to pageHtml instead of boardLanguage(home).","find":"pageHtml(token, boardLanguage(home))","replace":"pageHtml(token, 'en')"},"status":"passed","evidence":"2026-12-04T18:30:03.042Z test 1124 ms, changed run exit 1"},
  {"id":"board-language-mark","task":"t2","claim":"Each pushed fragment carries the current language, so an open page notices a change.","test":["node","--test","--test-name-pattern","board language daemon:","test/board-language.test.ts"],"mutation":{"file":"src/cmd/daemon.ts","intent":"Leave + languageMark(boardLanguage(home)) out of the fragment.","find":" + languageMark(boardLanguage(home))","replace":" + ''"},"status":"passed","evidence":"2026-12-04T18:30:34.652Z test 1213 ms, changed run exit 1"}
]
```

## Review and hand over

The reviewer checks:
- With English chosen, is the page the same as before apart from the picker line, the words meta of `{}`, the three `.lang` CSS lines and the appended script? Does no label change?
- Does `WORDS.nl` cover every fixed text of the page, the fragment, the script and the plan panel? Is the `AGENT` list free of label containers and complete for agent and owner text (card titles, notes, questions, directions, plan text, replies, logs)?
- Is `data-state`, `data-lane` or any other attribute that CSS or code reads still English?
- Does every pinned line under Read first still stand exactly once? Run `node --test test/plans-record.test.ts`.
- Is the whole suite green, including `test/board.test.ts` with its one-script check, its one-address check and the header lines of `board look one`?
- Does the page get no `select` from this plan, and does nothing import from `src/language.ts`?
- Is the artboard changed together with the page? Is the diff free of anything secret-shaped? Is any Dutch text outside `src/boardwords.ts` and the tests?

Hand over: the plan file and git are the whole state. After c1, the owner checks it through the real entry points:
1. Start `selfwind daemon` and open the board. Pick Nederlands in the top bar. The page loads again with Wacht op antwoord, Klaar and Bouwen as the lane heads, and with Dutch buttons.
2. Restart the daemon and load the board. It is still Dutch.
3. Write `{"language":"en"}` and a line break into `~/.selfwind/language.json`, or run `selfwind language en` once plan 0055 is on main. The open page loads again by itself in English, with every label as before.
4. Do the same with `nl`. The board is Dutch again, and card titles, questions and plan text stay as they were written.

Two things are left for a later goal, once plan 0055 is on main:
- Its line about `selfwind language` in `docs/commands.md` says that the words of the board stay English, which is then no longer true.
- `src/language.ts` and `src/boardwords.ts` then both read and write the same setting file, and one of them can use the other.
