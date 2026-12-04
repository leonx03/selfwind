# Add one global language setting for the text agents write for the owner

## Goal

The owner picks one language for the text that agents write for them, and Selfwind uses it in every repo. The text it covers is the planner's questions with their recommendations, and the intake's direction on the board. Everything else stays in English: plans, goals, code, commits, the ledger, GitHub issue sync, fixed board labels and buttons (a later part), and the CLI's own output.

The setting is kept per user in `~/.selfwind/language.json`, next to `repos.json`. There is no per-repo override. `selfwind language nl` sets it and `selfwind language` prints it. Every planner and intake session reads it when the session starts, so it survives a daemon restart. The board's process can read it with `readLanguage`, and nothing on the board changes in this part. The agents write the text in the chosen language themselves, with no translation service and no extra model call. AGENTS.md rule 1 gets an exception for this owner-facing text and names the measure it improves (Time).

The open points of the goal are settled as advised:
- The offered languages are `en` (English, the default) and `nl` (Dutch) only.
- CLI output is not translated. The CLI prints agent text as it was written.
- A question that is already open stays in the language it was asked in.

The code answers two more points, and neither needs a change:
- Stop reasons are built by code (`src/stop.ts` `describeStop`), not written by agents. They stay English here, with the fixed labels, until that later part.
- Merge and release gate questions are written by code in English (`src/ship.ts`, `src/heal.ts`). `--accept` copies a question's recommendation into its answer, so `approvals` in `src/align.ts` still finds `answer === recommendation`, also when a planner question is in Dutch.

Done when:
- `selfwind language nl` is kept.
- The next planner question and its recommendation are in Dutch on the board and in `selfwind status --all`.
- `--accept` works on such a question.
- The plan file is still English.
- `selfwind language en` brings English back.

## Read first

- `src/repos.ts`: `reposFile` and `writeRepos` show where global files live (`<home>/.selfwind/`) and how a file is written whole or not at all (a temp file, then rename). `src/language.ts` follows the same pattern.
- `src/cmd/repos.ts`: the shape of a command: `summary`, `main(args)`, usage on stderr with exit 2, errors on stderr with exit 1. `bin/selfwind.ts` finds a command by its file name in `src/cmd/`.
- `src/cmd/start.ts`:
  - `Deps`, `Resolved` and `resolveDeps` are the injectable parts of a carry.
  - `align` builds the planner prompt `base` from `skillBody('lead')` and `leadBrief(goal, answers, replies)`, then adds `## Last attempt` after it.
- `src/intake.ts`:
  - `IntakeResolved` and `intakeDeps(home, deps)`. The home is explicit here.
  - `direction()` builds its prompt with `boardOpening(root, idea)`, and its retry reuses that `prompt`.
  - `BOARD_GOALS` is the list of lines of the goals session.
- `src/align.ts`: `answerQuestion` with `null` (what `--accept` does) stores the recommendation as the answer, and `approvals` compares the two. This plan does not change this file.
- `docs/commands.md` and `test/commands-doc.test.ts`:
  - `DOC` holds the whole file, line for line.
  - `commands all:` checks that every command `selfwind` lists is named in the doc.
- `AGENTS.md` rule 1.
- Everything written in the repo stays in English, test data included, except the Dutch sample texts inside tests. There are no secret-shaped literals.
- Pinned lines: criteria of older plans pin texts in files this plan changes, and `plans record` in `test/plans-record.test.ts` checks that each one still stands exactly once in its file. This plan replaces none of them, so no older plan gets a Replaced line. Keep each pinned text once, and write none of them a second time. The ones next to the change:
  - `src/cmd/start.ts`:
    - `leadBrief(goal, answers, replies)` (plan 0049): the call itself stays exactly like this. Add the note outside its parentheses.
    - `log: d.log });`
    - `role: 'planner'`
    - `deadlineMs: d.config.deadlines.plan });`
    - `if (opts.config === undefined) d.config = readCfg(root);`
    - `for (let level = from.level; level < tries; level++) {`
  - `src/intake.ts`:
    - `'## On the board', '', ...BOARD_FIRST]`: `boardOpening` and `BOARD_FIRST` do not change.
    - `...DIRECTION_SHAPE,`
    - `deps.seats ?? seatsOf(home)`
    - ``Leave the `Image: ` lines out of the goals``
    - `const again = await runSession(root, id, `
    - `rec.answer, rec.choices ?? []);`
    - `role: 'intake', seat: seat.name`
  - `docs/commands.md`: every existing line stays as it is. This plan only adds one line.

## Tasks

```json
[
  {"id": "t1", "checkpoint": "c1", "title": "The language setting: a global file, the selfwind language command, its doc line and the AGENTS.md exception", "owns": ["src/language.ts", "src/cmd/language.ts", "test/language.test.ts", "docs/commands.md", "test/commands-doc.test.ts", "AGENTS.md"], "waits": [], "why": ""},
  {"id": "t2", "checkpoint": "c1", "title": "The planner writes its questions and recommendations in the chosen language, and its plan in English", "owns": ["src/cmd/start.ts", "test/start.test.ts"], "waits": ["t1"], "why": "It imports Language, LANGUAGES and readLanguage from src/language.ts, which t1 writes."},
  {"id": "t3", "checkpoint": "c1", "title": "The intake writes its direction in the chosen language, and its goals in English", "owns": ["src/intake.ts", "test/intake.test.ts"], "waits": ["t1"], "why": "It imports Language, LANGUAGES, readLanguage and writeLanguage from src/language.ts, which t1 writes."}
]
```

### t1

New file `src/language.ts`:

```
export const LANGUAGES = { en: 'English', nl: 'Dutch' } as const;
export type Language = keyof typeof LANGUAGES;
export function languageFile(home: string = os.homedir()): string            // join(home, '.selfwind', 'language.json')
export function loadLanguage(text: string | null): { language: Language } | { error: string }
export function readLanguage(home: string = os.homedir()): Language
export function writeLanguage(language: Language, home: string = os.homedir()): void
```

- The file holds `{"language": "<code>"}` and a line break.
- `loadLanguage(null)` (no file) gives `en`.
- `loadLanguage` refuses each of these with one error and no language:
  - text that is not JSON;
  - a value that is not an object;
  - a missing `language`;
  - an unknown key;
  - a code that is not a key of `LANGUAGES`.
- `readLanguage` throws `cannot read <file>: <error>` for a file that does not load, as `readRepos` does.
- `writeLanguage` makes the folder, writes a temp file `${file}.${process.pid}.tmp` and renames it over the file. No temp file stays behind.

New file `src/cmd/language.ts`:

- `summary`: `language [en|nl]: the language agents write the owner's questions and directions in`.
- `selfwind language` prints `<code> (<name>)`, for example `nl (Dutch)`, and exits 0.
- `selfwind language <code>`, with a code from `LANGUAGES`:
  - It calls `writeLanguage`.
  - It prints `language <code> (<name>): the next questions, recommendations and directions are written in <name>; plans, goals and code stay English`.
  - It exits 0.
  - It does not knock on the daemon: every session reads the file when it starts.
- Any other argument, or more than one, prints `usage: selfwind language [en|nl]` on stderr, exits 2 and writes nothing.
- A file that does not read prints its error on stderr and exits 1.

`docs/commands.md`: add one line right after the `selfwind repos` line, and add the same line at the same place in `DOC` in `test/commands-doc.test.ts`:

```
- `selfwind language [en|nl]` prints or sets the language agents write the owner's text in: the planner's questions and their recommendations, and the intake's direction on the board. English (`en`) is the default and Dutch (`nl`) is the other choice. Plans, goals, code, commits, the ledger, GitHub issues and the words of the board and the CLI themselves stay English. The setting is kept per user, in `~/.selfwind/language.json`, and holds for every repo on the list. A question that is already open stays in the language it was asked in.
```

`AGENTS.md` rule 1 becomes:

```
1. **English everywhere**: code, docs, board items, commits. One exception: the text agents write for the owner, the planner's questions and recommendations and the intake's direction, is in the language set with `selfwind language`. It improves Time: an owner answers a question in their own language sooner. Plans, goals, code, commits and the ledger stay English, because the charter and the planner depend on one language.
```

Tests in `test/language.test.ts`. Each one uses a fresh temp home, and a spawned command gets `HOME` and `USERPROFILE` set to it, as `test/repos.test.ts` does:
- `language store: no file is en, a written language reads back, and a bad file throws with its path`:
  - No file gives `en`.
  - `writeLanguage('nl', home)` then gives `nl`, and no `.tmp` file stays in the folder.
  - `loadLanguage` refuses each bad shape listed above.
  - A file holding `{"language":"de"}` makes `readLanguage` throw with the file path in the message.
- `language command: sets nl, a new process reads nl, refuses an unknown code and goes back to en`:
  - `language nl` exits 0.
  - A second process of `language` prints `nl (Dutch)`. That second process stands in for a daemon restart.
  - `language de` exits 2 with the usage and leaves the file as it was.
  - `language en` exits 0, and `language` then prints `en (English)`.

### t2

`src/cmd/start.ts`:

- `Deps` gets `language?: Language`.
- `Resolved` gets `language: Language`.
- `resolveDeps` adds `language: d.language ?? readLanguage(),`. A carry reads the file once when it starts, and the daemon runs each carry in its own process, so a change holds from the next planner session on.
- Add a pure function `plannerLanguage(language: Language): string`:
  - For `en` it returns `''`, so the prompt stays exactly as it is today.
  - For any other code it returns:
    ```
    \n## Language\n\nThe owner reads <name>. Write the question and the recommendation of each question in <name>; this replaces "all in English" for those two texts only. The ids, the plan and everything in it stay in English, and code names, paths and commands stay as they are.\n
    ```
- In `align`, `base` becomes the same text as today with `${plannerLanguage(d.language)}` added right after `${leadBrief(goal, answers, replies)}`. Leave the call `leadBrief(goal, answers, replies)` itself as it is (it is pinned). `## Last attempt` still comes after `base`.
- Nothing else changes. A Dutch question is stored as the lead wrote it, and `src/align.ts` stays as it is.

`test/start.test.ts`:

- The harness that builds the deps of a carry passes `language: 'en'` unless a test gives another language, so no test reads the developer's real home.
- New test `planner language: with nl the lead prompt asks for Dutch questions and an English plan, and --accept takes the Dutch recommendation`:
  - With `language: 'nl'`, the first lead reply is a JSON list holding one question with a Dutch `question` and `recommendation`.
  - The lead prompt holds `## Language` and `Write the question and the recommendation of each question in Dutch`.
  - The questions file holds the Dutch texts unchanged.
  - `answerQuestion(questions, id, null, now)` sets the answer to exactly that recommendation.
  - A carry with `language: 'en'` gives a lead prompt without `## Language`.

### t3

`src/intake.ts`:

- `IntakeResolved` gets `language: Language`.
- `intakeDeps(home, deps)` sets `language: readLanguage(home)`. The home is the one the board passes, so tests use their temp home. Keep `deps.seats ?? seatsOf(home)` as it is.
- Add a pure function `directionLanguage(language: Language): string`:
  - For `en` it returns `''`.
  - For any other code it returns:
    ```
    \n## Language\n\nThe owner reads <name>. Write every text of the direction in <name>, except the idea, which stays as the owner wrote it; this replaces the English that the lines above ask for. Code names stay as they are.\n
    ```
- In `direction()`, `prompt` becomes `boardOpening(root, idea)` followed by `directionLanguage(d.language)`. The retry line keeps using `prompt`, so the retry keeps the note too.
- `BOARD_FIRST` and `boardOpening` do not change.
- `BOARD_GOALS` gets one more line, always, as its last: `Write every goal in English, whatever language the direction, the answer and the choices are in.` A direction asked in Dutch then still gives English goals, even after the language went back to `en`.
- `goalsPrompt` reads no language.

New tests in `test/intake.test.ts`. They use the file's existing temp home and fake session, and read the prompts from the fake session's calls:
- `intake language: with nl in the home's language file the direction prompt asks for Dutch, and with en it does not`:
  - Call `writeLanguage('nl', home)`, then make a new idea. Its direction prompt still holds every line of `BOARD_FIRST`, and also `## Language` and `Write every text of the direction in Dutch`.
  - Call `writeLanguage('en', home)`, then make another new idea. Its prompt has no `## Language`.
- `intake goals english: the goals prompt asks for English goals`: `goalsPrompt('/repo/x', 'Een ding', 'Doel: a', null)` holds the new `BOARD_GOALS` line exactly.

## Checkpoints

```json
[
  {"id": "c1", "title": "One language for the owner's text", "delivers": "selfwind language sets English or Dutch for every repo. The planner's questions and recommendations and the intake's direction come in that language. Plans and goals stay English.", "use": ["node", "bin/selfwind.ts", "language"], "status": "open", "commit": null, "evidence": null}
]
```

## How it runs

There is one checkpoint. t1 runs first. t2 and t3 then run side by side: each imports from `src/language.ts`, and they share no file. Nothing here needs a human, so the plan names no manual action.

## The proof

```json
[
  {"id": "language-store", "task": "t1", "claim": "A missing language file reads as English, a written language reads back, and a bad file throws with its path.", "test": ["node", "--test", "--test-name-pattern", "language store:", "test/language.test.ts"], "mutation": {"file": "src/language.ts", "intent": "Make loadLanguage give nl instead of en when there is no file.", "find": "", "replace": ""}, "status": "failed", "evidence": null},
  {"id": "language-cmd", "task": "t1", "claim": "selfwind language nl is kept for the next process, an unknown code is refused, and en brings English back.", "test": ["node", "--test", "--test-name-pattern", "language command:", "test/language.test.ts"], "mutation": {"file": "src/cmd/language.ts", "intent": "Leave out the writeLanguage call, so a set language is not kept.", "find": "", "replace": ""}, "status": "failed", "evidence": null},
  {"id": "language-doc", "task": "t1", "claim": "docs/commands.md names the selfwind language command.", "test": ["node", "--test", "--test-name-pattern", "commands all:", "test/commands-doc.test.ts"], "mutation": {"file": "docs/commands.md", "intent": "Call the command `selfwind lang` instead of `selfwind language` in its doc line.", "find": "", "replace": ""}, "status": "failed", "evidence": null},
  {"id": "planner-language", "task": "t2", "claim": "With the language nl, the planner's prompt asks for the question and its recommendation in Dutch and the plan in English.", "test": ["node", "--test", "--test-name-pattern", "planner language:", "test/start.test.ts"], "mutation": {"file": "src/cmd/start.ts", "intent": "Leave the plannerLanguage note out of base in align.", "find": "", "replace": ""}, "status": "failed", "evidence": null},
  {"id": "intake-language", "task": "t3", "claim": "The intake reads the language from the home's file and asks for the direction in Dutch when it is nl.", "test": ["node", "--test", "--test-name-pattern", "intake language:", "test/intake.test.ts"], "mutation": {"file": "src/intake.ts", "intent": "Set the language in intakeDeps to 'en' instead of reading the home's file.", "find": "", "replace": ""}, "status": "failed", "evidence": null},
  {"id": "intake-goals-english", "task": "t3", "claim": "The goals session is asked for English goals, whatever language the direction is in.", "test": ["node", "--test", "--test-name-pattern", "intake goals english:", "test/intake.test.ts"], "mutation": {"file": "src/intake.ts", "intent": "Drop the English line from BOARD_GOALS.", "find": "", "replace": ""}, "status": "failed", "evidence": null}
]
```

## Review and hand over

The reviewer checks:
- Does `selfwind language` with no setting print `en (English)`, with nothing written?
- For `en`, are the planner prompt and the direction prompt exactly what they were before this plan?
- Does every pinned line under Read first still stand exactly once? Run `node --test test/plans-record.test.ts`.
- Did anything change outside the owned files, in particular `src/align.ts`, `src/stop.ts`, `skills/` or the board?
- Is the whole suite green? Is there anything secret-shaped in the diff?

Hand over: the plan file and git are the whole state. After c1, the owner checks it through the real entry points:
1. Run `selfwind language nl` and restart the daemon. `selfwind language` still prints `nl (Dutch)`.
2. Start a goal that needs a question. The question and its recommendation are in Dutch on the board and in `selfwind status --all`.
3. Run `selfwind answer <plan> <question id> --accept`. The answer is the Dutch recommendation, and merge and release gates still pass as before, because their questions are written in English by code.
4. The plan file the planner then writes is in English.
5. Run `selfwind language en`. The next question is in English again, while the questions that are already open stay as they were asked.

Stop reasons and the fixed board labels and buttons stay English until the later part.
