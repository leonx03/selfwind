# Board labels and buttons in the global language

## Goal

The board shows its fixed text in the language from the global setting that plan 0055 added (`~/.selfwind/language.json`, `src/language.ts`). This covers lane names, buttons, labels, badges, the fixed text of the plan panel and the `lang` attribute of the page. An owner who chose Dutch sees, for example, Klaar, Bouwen and Geleverd in place of Ready, Building and Shipped.

The board gets a language picker in its top bar. The picker writes the same global setting as `selfwind language`, and the page then loads again in the new language. When the setting changes on the CLI, an open page also loads again by itself: the daemon already watches `~/.selfwind`, and the board fragment now carries the language. The page reads the setting on every load, so the choice holds after a daemon restart.

The translation runs in the browser:
- The page carries a word list from English text to the chosen language.
- A small script replaces each fixed text it finds there.
- It skips the containers that hold agent-written or owner-written text.

This leaves every English source line (and every line an older plan pins) as it is.

Some text stays English:
- Agent text, which plan 0055 already handles.
- Plan text in the panel, stop summaries, refusal reasons from the daemon, repo names, paths and times.
- Plans, goals, code, commits and the ledger.
- GitHub issue sync and CLI output.

There is no translation service and no per-repo language.

The goal's open point is settled as advised: fall back to English per label. The picker offers every language in `LANGUAGES` (today `en` and `nl`, and `nl` gets a full set). A text with no entry in a language's word list stays English.

Done when:
- Choosing Nederlands in the picker sets the global setting.
- The board labels and buttons then show in Dutch, and stay Dutch after a daemon restart.
- `selfwind language nl` gives the same board.
- `selfwind language en`, or English in the picker, brings back every English label.

## Read first

- `src/language.ts` (plan 0055) holds `LANGUAGES` (`{ en: 'English', nl: 'Dutch' }`), `Language`, `readLanguage(home)` (throws on a bad file) and `writeLanguage(language, home)`. This plan needs plan 0055 shipped first.
- `src/board.ts`:
  - `pageHtml(token)` builds the whole page. It has one `<script>` that holds `SCRIPT`, which defines the page-level `postJson(path, body)`, `said` and `token`.
  - `boardHtml` gives the fragment pushed on `/events`, and `paint` puts it into `#board`.
  - The fixed texts live in `pageHtml`, `boardHtml`, `cardHtml`, `seatsHtml`, `answerControls`, `questionHtml` and in the strings of `SCRIPT`.
- `src/boardplan.ts` holds the fixed texts of the plan panel ('Shipped', 'Replies', 'Show plan', 'Full log', the numbers and the empty lines). `src/stop.ts` has `KIND_LABEL`, the badge texts.
- `src/boardserver.ts`: `guarded(handle, refresh)` checks origin, token and JSON. Routes are added as `if (reply) routes.set('POST /reply', guarded(reply, true));`.
- `src/cmd/daemon.ts`:
  - Line 210 is the `startBoard({...})` call.
  - `boardDirs(home)` watches `join(home, '.selfwind')`, so a write of `language.json` calls `changed()` and pushes a new fragment.
- `test/board.test.ts`, the page harness:
  - It runs everything between `<script>\n` and `\n</script>` in a vm.
  - Its `document.getElementById` gives `null` for an unknown id, and it has no `MutationObserver`.
  - The `board page` test wants exactly one `<script>` element and exactly one `http://` or `https://` in the page (the fonts link).
- `test/daemon-cmd.test.ts` shows how to drive the real daemon: `startDaemonCli`, `stopDaemon`, `boardUrl`, `eventsOf`, `cliEnv`, the token from `<meta name="selfwind-token">`, and posts that carry `Origin` and `X-Selfwind-Token`. These helpers are not exported, so copy the ones you need.
- Everything written in the repo stays in English, except the Dutch words in `src/boardwords.ts` and the Dutch texts inside tests. There are no secret-shaped literals.

Pinned lines: criteria of older plans pin texts in files this plan changes, and `node --test test/plans-record.test.ts` checks that each one stands exactly once in its file. This plan replaces none of them, so no older plan gets a Replaced line. Keep each pinned text as it is, and write none of them a second time in the same file. The ones next to the change are:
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
- `src/board.ts`: every label line stays exactly as it is. The examples are `export const LANES: readonly Lane[] = ['Needs answer', 'Ready', 'Building'];`, `Follow advice</button>`, `+ Add repo</a>`, `<span class="rec">Advice:</span>`, `const label = lane === 'Building' ? '1 at a time · ' : '';`, `>Attach repo</button>`, `attachStep.textContent = 'step ' + n + ' of 3';` and `'X-Selfwind-Token': token`. This plan changes only `pageHtml`, adds one CSS line and touches no line of `SCRIPT`.
- `docs/commands.md`: the criteria `language-doc` and `language-doc-line` of plan 0055 pin text in the `selfwind language` line. Keep `selfwind language` and ``Dutch (`nl`) is the other choice`` exactly as they are, and change only the sentence named under t1.

## Tasks

```json
[
  {"id": "t1", "checkpoint": "c1", "title": "The board's word lists, the browser script that applies them, the language route handler, and the doc and charter lines", "owns": ["src/boardwords.ts", "test/boardwords.test.ts", "AGENTS.md", "docs/commands.md", "test/commands-doc.test.ts"], "waits": [], "why": ""},
  {"id": "t2", "checkpoint": "c1", "title": "The page carries the language, the word list and the picker; the daemon serves POST /language and marks each fragment with the language", "owns": ["src/board.ts", "src/boardserver.ts", "src/cmd/daemon.ts", "design/project/Board.dc.html", "test/board-language.test.ts"], "waits": ["t1"], "why": "It imports wordsFor, NATIVE, LANGUAGE_SCRIPT, boardLanguage, languageMark and languageRoute from src/boardwords.ts, which t1 writes."}
]
```

### t1

New file `src/boardwords.ts`:

```
import type { Language } from './language.ts';
export const NATIVE: Record<Language, string>                                  // { en: 'English', nl: 'Nederlands' }
export const WORDS: Partial<Record<Language, Record<string, string>>>          // nl only; en has no list
export function wordsFor(language: Language): Record<string, string>           // a copy of WORDS[language], or {} when there is none (en included)
export function boardLanguage(home: string = os.homedir()): Language           // readLanguage(home), or 'en' when the file does not read
export function languageMark(language: Language): string                       // `<p data-lang="${language}" hidden></p>`
export function languageRoute(home: string, body: unknown): Promise<{ ok: true } | { ok: false; reason: string }>
export const LANGUAGE_SCRIPT: string                                           // browser code, appended after SCRIPT in the same <script>
```

The word list:
- A key is the exact English text as the board shows it, trimmed.
- A key may hold placeholders `{name}`, where `name` is one or more of `a-z`, for the parts that code fills in. Examples: `{done} of {total} checkpoints done`, `1 at a time · {count}`, `step {n} of 3` and `Your idea: “{idea}”`.
- A value holds exactly the same placeholders as its key.

`WORDS.nl` has one entry for each fixed text that a person sees on the board. That means:
- Every text in `pageHtml`, `boardHtml` and the functions it calls.
- The visible strings and the `aria-label` texts of `SCRIPT`, including the refusal lines that the script writes itself, such as `The board cannot reach the daemon.`.
- The fixed texts of `src/boardplan.ts`.
- The values of `KIND_LABEL`.
- `Selfwind board` (the title) and `Language` (the picker's label).

It holds at least these entries, with these values:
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

A text that is the same in Dutch (for example `Intake`) needs no entry.

`languageRoute(home, body)`:
- It accepts only a plain object whose only key is `language` and whose value is a key of `LANGUAGES`. It calls `writeLanguage(language, home)` and gives `{ ok: true }`.
- Anything else gives `{ ok: false, reason: 'language must be one of en, nl' }` and writes nothing. The list in the reason is built from the keys of `LANGUAGES`.
- A throw of `writeLanguage` gives `{ ok: false, reason: <its message> }`.

`LANGUAGE_SCRIPT` is plain browser JavaScript (ES5 style, like `SCRIPT`) that holds no `http://` and no `https://`. It defines these at the top level:
- `var SKIP`: a selector for the containers whose whole text is agent or owner text: `pre, code, textarea, input, select, .md, .title, .plan-title, .note, .questions dt, .direction, .dir-title, .dir-summary, .dir-q, .dir-in, .dir-out, .dir-check, .dir-parts, .dir-refs, .dir-box, .intake-idea, .wait-idea, .failed-idea, .failed-reason, .reply-text, .log-text, .fail`.
- `function translateText(words, text)`:
  - It keeps the leading and trailing whitespace of `text` and looks up the trimmed rest.
  - An exact key comes first. After that it tries each key with placeholders, in the order of the keys, as an anchored pattern. In that pattern every placeholder is `(.+?)` and every other character is literal.
  - On a match it gives the value, with the captured parts put back in unchanged and the same surrounding whitespace.
  - It gives `null` when nothing matches, so the English text stays.
- `function translateTree(words, root)`:
  - For `root` and every node under it, a text node is translated by `translateText` unless its parent element has `closest(SKIP) !== null`.
  - For each element that is not inside `SKIP`, the `aria-label` and `title` attributes are translated the same way.
  - Other attributes, such as `data-state` and `data-lane`, are never touched.
- A start block that runs only when `document.getElementById('language')` is not `null`. On a page without the picker (and in the vm harness of `test/board.test.ts`), the script does nothing. The block does the following:
  - It reads `words` from `JSON.parse` of the `content` of `meta[name="selfwind-words"]`.
  - It runs `translateTree(words, document.body)`, and sets `document.title` to its translation when there is one.
  - It observes `document.body` with a `MutationObserver` (`childList`, `subtree`, `characterData`). Each added node goes through `translateTree`, and each changed text node through `translateText`.
  - After that, when `document.querySelector('#board [data-lang]')` exists and its `data-lang` differs from `document.documentElement.lang`, it calls `location.reload()`.
  - On the picker's `change`, it calls `postJson('/language', { language: picker.value })`, which `SCRIPT` defines.
    - On a reply with `ok`, it calls `location.reload()`.
    - Otherwise it sets `said.textContent` to `reply.reason` and shows `said`.
    - On a failed fetch it shows `The board cannot reach the daemon.` the same way.

`docs/commands.md`, in the `selfwind language` line: replace only the sentence `Plans, goals, code, commits, the ledger, GitHub issues and the words of the board and the CLI themselves stay English.` with:

```
The board shows its fixed labels and buttons in that language too, and its language picker sets the same setting; a label with no translation stays English. Plans, goals, code, commits, the ledger, GitHub issues and the CLI's own words stay English.
```

Make the same change in `DOC` in `test/commands-doc.test.ts`.

`AGENTS.md` rule 1: add this sentence at the end of the rule and keep the rest of the line as it is:

```
The board's fixed labels and buttons follow the same setting; their translations, in `src/boardwords.ts`, are the only text in another language in the source.
```

Tests in `test/boardwords.test.ts`. Each test that writes uses a fresh temp home.
- `board words nl: the Dutch list has the named labels with their placeholders, and English has no list`:
  - `wordsFor('nl')` gives exactly `Klaar`, `Bouwen` and `Geleverd` for `Ready`, `Building` and `Shipped`.
  - Every other key named above is present, with a non-empty value that differs from its key.
  - For every entry, the set of `{name}` placeholders of the key equals that of the value.
  - `wordsFor('en')` deep-equals `{}`.
- `board words text: translateText translates exact and placeholder texts, keeps the spaces, and gives null for an unknown text`:
  - Run `LANGUAGE_SCRIPT` with `vm.runInNewContext` in a context whose `document.getElementById` gives `null`, then call `context.translateText`.
  - `' Ready '` gives `' Klaar '`.
  - `'2 of 3 checkpoints done'` gives `'2 van 3 checkpoints klaar'`.
  - `'Your idea: “Add a thing”'` gives `'Jouw idee: “Add a thing”'`.
  - `'Something else'` gives `null`.
  - With `{}` as words, `'Ready'` gives `null`.
- `board words skip: translateTree translates labels and aria-labels and leaves agent text alone`:
  - Use a small fake tree (elements with `nodeType` 1, `childNodes`, `getAttribute`, `setAttribute`, and `closest` that checks a class list against the selectors; text nodes with `nodeType` 3, `data` and `parentElement`).
  - A `button` with the text `Follow advice` becomes `Advies volgen`.
  - A `textarea` with `aria-label="Language"` stays as it is, because textarea is in `SKIP`, while a `section` with that aria-label becomes `Taal`.
  - An `h3.title` with the text `Ready` stays `Ready`.
- `board words script: the picker posts the language and reloads, and a fragment in another language reloads the page`:
  - The context has a picker (value `nl`, with `addEventListener`), the words meta, `document.body`, `document.documentElement.lang = 'en'`, `document.title`, a fake `MutationObserver` that keeps its callback, `location.reload` that counts, and a `postJson` and `said` like `SCRIPT`'s.
  - The picker's change posts `{ language: 'nl' }` to `/language`, and an `ok` reply calls `reload` once.
  - A refusal shows its reason in `said` and does not reload.
  - With `#board [data-lang]` set to `nl`, calling the kept observer callback calls `reload`. With it set to `en`, it does not.
- `board words route: languageRoute writes a known language to the home file and refuses anything else`:
  - `{ language: 'nl' }` gives `{ ok: true }`, and `readLanguage(home)` is `nl`.
  - `{ language: 'de' }`, `{ language: 'nl', x: 1 }`, `'nl'` and `null` each give `ok: false` with the reason, and the file still says `nl`.
  - `boardLanguage(home)` gives `nl`. With the file overwritten with `{"language":"de"}`, it gives `en`.

### t2

`src/board.ts`:
- `pageHtml(token: string, language: Language = 'en')`.
- `'<html lang="en">'` becomes `<html lang="${language}">`.
- Right after the token meta, add `<meta name="selfwind-words" content="${escapeHtml(JSON.stringify(wordsFor(language)))}">`.
- In the `top-side` line, before the pill, add `<select id="language" class="lang" aria-label="Language">`. Give it one `<option value="<code>">NATIVE[code]</option>` per key of `LANGUAGES`, in that order. The option of `language` carries ` selected`.
- Add one CSS line after the `.new-goal` line: `.lang { ... }` in the look of `.pill`: IBM Plex Mono 12px, `var(--card)` ground, `var(--text)` text, a 3px `var(--text)` border, 10px corners, padding 8px 12px, min-height 40px, cursor pointer.
- The one `<script>` element holds `SCRIPT`, then a line break, then `LANGUAGE_SCRIPT`. There is still exactly one `<script>` element.
- Nothing else in `src/board.ts` changes.

`src/boardserver.ts`:
- `BoardOptions` gets `language?: (body: unknown) => Promise<AnswerReply>;`.
- Add `const language = opts.language; if (language) routes.set('POST /language', guarded(language, true));`. The route is guarded like `/reply`, and on `ok` it calls `changed()`, so every open page gets a fragment with the new mark.

`src/cmd/daemon.ts`, in the `startBoard({...})` call:
- `page: pageHtml` becomes `page: (token) => pageHtml(token, boardLanguage(home))`, so every load reads the setting.
- `fragment` becomes `async (f) => boardHtml(await boardData(home), f) + languageMark(boardLanguage(home))`.
- Add `language: async (body) => languageRoute(home, body), ` right after `watched: () => boardDirs(home), `.
- Keep every pinned text of the line exactly once.

`design/project/Board.dc.html`:
- Read first: `DESIGN.md` and `design/project/Board.dc.html`.
- In the top bar (line 28), before the pill, add the language picker in the same look as the CSS above, showing `English`.

New tests in `test/board-language.test.ts`:
- `board language page: the page carries its language, its word list and the picker`:
  - `pageHtml('tok', 'nl')` holds `<html lang="nl">`.
  - Its `selfwind-words` meta, unescaped and parsed, deep-equals `wordsFor('nl')`.
  - It holds `<option value="nl" selected>Nederlands</option>` and `<option value="en">English</option>`.
  - It has exactly one `<script>` element, whose text ends with `LANGUAGE_SCRIPT`.
  - `pageHtml('tok')` holds `<html lang="en">`, a words meta of `{}` and `<option value="en" selected>English</option>`.
- `board language guard: POST /language without the token is refused and writes nothing`:
  - Start `startBoard` on port 0 with `language: async (body) => languageRoute(home, body)` and a temp home.
  - A post with `Origin` and without `X-Selfwind-Token` gets 403, and `languageFile(home)` does not exist.
  - The same post with the token gets 200 and `{ ok: true }`.
- `board language daemon: the picker, a restart and the CLI all set the board's language`. The test drives the real daemon (`selfwind daemon` with `SELFWIND_BOARD_PORT=0`) in a temp home with an empty repo list:
  - `GET /` holds `<html lang="en">`.
  - With an open `/events` stream, a post of `{"language":"nl"}` to `/language`, with `Origin` and the token, gives `{ ok: true }`, and a later event holds `<p data-lang="nl" hidden></p>`.
  - `GET /` then holds `<html lang="nl">` and `Klaar` in the words meta.
  - Stop the daemon and start a new one in the same home. `GET /` still holds `<html lang="nl">`.
  - Run `selfwind language en` in that home, and the next `GET /` holds `<html lang="en">` and a words meta of `{}`.
  - Run `selfwind language nl`, and the next `GET /` holds `<html lang="nl">` again.
  - Stop the daemon in a `finally`.

## Checkpoints

```json
[
  {"id": "c1", "title": "The board speaks the owner's language", "delivers": "A picker on the board and selfwind language both set the global language. The board's lane names, buttons, labels and lang attribute follow it, after a daemon restart too. English brings every English label back, and a label without a translation stays English.", "use": ["node", "bin/selfwind.ts", "daemon"], "status": "open", "commit": null, "evidence": null}
]
```

## How it runs

There is one checkpoint. t1 runs first. t2 waits for it, because it imports from `src/boardwords.ts`.

This plan needs plan 0055 shipped first, since both tasks import from `src/language.ts`. It does not run before 0055 is on main. Nothing here needs a human, so the plan names no manual action.

## The proof

```json
[
  {"id": "board-words-nl", "task": "t1", "claim": "With nl the word list gives Klaar, Bouwen and Geleverd and the other named labels, and with en it gives nothing, so every label stays English.", "test": ["node", "--test", "--test-name-pattern", "board words nl:", "test/boardwords.test.ts"], "mutation": {"file": "src/boardwords.ts", "intent": "Make wordsFor return the nl list for every language, en included.", "find": "", "replace": ""}, "status": "failed", "evidence": null},
  {"id": "board-words-text", "task": "t1", "claim": "translateText translates a text with placeholders and keeps the filled-in parts unchanged.", "test": ["node", "--test", "--test-name-pattern", "board words text:", "test/boardwords.test.ts"], "mutation": {"file": "src/boardwords.ts", "intent": "Make the pattern of a placeholder (\\d+) instead of (.+?), so a placeholder only takes digits.", "find": "", "replace": ""}, "status": "failed", "evidence": null},
  {"id": "board-words-skip", "task": "t1", "claim": "translateTree leaves the text of an agent-text container such as a card title in English.", "test": ["node", "--test", "--test-name-pattern", "board words skip:", "test/boardwords.test.ts"], "mutation": {"file": "src/boardwords.ts", "intent": "Remove .title from the SKIP selector.", "find": "", "replace": ""}, "status": "failed", "evidence": null},
  {"id": "board-words-script", "task": "t1", "claim": "After an ok reply to the picker's post, the page loads again.", "test": ["node", "--test", "--test-name-pattern", "board words script:", "test/boardwords.test.ts"], "mutation": {"file": "src/boardwords.ts", "intent": "In the reply handler of the picker's post, replace location.reload() with void 0.", "find": "", "replace": ""}, "status": "failed", "evidence": null},
  {"id": "board-words-route", "task": "t1", "claim": "languageRoute writes a known language to the home's language file.", "test": ["node", "--test", "--test-name-pattern", "board words route:", "test/boardwords.test.ts"], "mutation": {"file": "src/boardwords.ts", "intent": "Leave out the writeLanguage call in languageRoute.", "find": "", "replace": ""}, "status": "failed", "evidence": null},
  {"id": "board-words-doc", "task": "t1", "claim": "docs/commands.md says that the board shows its fixed labels and buttons in the chosen language.", "test": ["node", "--test", "--test-name-pattern", "commands doc:", "test/commands-doc.test.ts"], "mutation": {"file": "docs/commands.md", "intent": "Write `fixed labels` instead of `fixed labels and buttons` in the selfwind language line.", "find": "", "replace": ""}, "status": "failed", "evidence": null},
  {"id": "board-language-page", "task": "t2", "claim": "The page's lang attribute is the chosen language.", "test": ["node", "--test", "--test-name-pattern", "board language page:", "test/board-language.test.ts"], "mutation": {"file": "src/board.ts", "intent": "Write <html lang=\"en\"> in pageHtml whatever the language.", "find": "", "replace": ""}, "status": "failed", "evidence": null},
  {"id": "board-language-guard", "task": "t2", "claim": "POST /language without the board's token is refused.", "test": ["node", "--test", "--test-name-pattern", "board language guard:", "test/board-language.test.ts"], "mutation": {"file": "src/boardserver.ts", "intent": "Register POST /language with a handler that calls language(body) without guarded.", "find": "", "replace": ""}, "status": "failed", "evidence": null},
  {"id": "board-language-daemon", "task": "t2", "claim": "The daemon serves the page in the language set by the picker or the CLI, also after a restart.", "test": ["node", "--test", "--test-name-pattern", "board language daemon:", "test/board-language.test.ts"], "mutation": {"file": "src/cmd/daemon.ts", "intent": "Pass 'en' to pageHtml instead of boardLanguage(home).", "find": "", "replace": ""}, "status": "failed", "evidence": null},
  {"id": "board-language-mark", "task": "t2", "claim": "Each pushed fragment carries the current language, so an open page notices a change.", "test": ["node", "--test", "--test-name-pattern", "board language daemon:", "test/board-language.test.ts"], "mutation": {"file": "src/cmd/daemon.ts", "intent": "Leave + languageMark(boardLanguage(home)) out of the fragment.", "find": "", "replace": ""}, "status": "failed", "evidence": null}
]
```

## Review and hand over

The reviewer checks:
- With English chosen, is the page the same as before apart from the picker, the words meta of `{}`, the `.lang` CSS line and the appended script? Does no label change?
- Does `WORDS.nl` cover every fixed text of the page, the fragment, the script and the plan panel? Is the `SKIP` list free of label containers and complete for agent and owner text (card titles, notes, questions, directions, plan text, replies, logs)?
- Is `data-state`, `data-lane` or any other attribute that CSS or code reads still English?
- Does every pinned line under Read first still stand exactly once? Run `node --test test/plans-record.test.ts`.
- Is the whole suite green, including `test/board.test.ts` with its one-script check and its one-address check?
- Is the artboard changed together with the page? Is the diff free of anything secret-shaped? Is any Dutch text outside `src/boardwords.ts` and the tests?

Hand over: the plan file and git are the whole state. After c1, the owner checks it through the real entry points:
1. Start `selfwind daemon` and open the board. Pick Nederlands in the top bar. The page loads again with Wacht op antwoord, Klaar and Bouwen as the lane heads, and with Dutch buttons.
2. Restart the daemon and load the board. It is still Dutch.
3. Run `selfwind language en`. The open page loads again by itself in English, with every label as before.
4. Run `selfwind language nl`. The board is Dutch again, and card titles, questions and plan text stay as they were written.
