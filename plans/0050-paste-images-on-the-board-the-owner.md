# Plan 0050: paste images on the board

## Goal

The owner wants to paste screenshots on the board so that a goal or a reply can show what they mean. They decided the following on 2026-12-03:

- **Adding images.** Ctrl+V of an image, or a drop of an image file, works in the New goal text and in the Reply text of the selected plan. Each image shows as a small thumbnail under the text, with a remove button. The board takes png, jpeg and webp, at most 5 MB each and at most 5 per message.
- **Where they are kept.** The images stay outside git, under `.selfwind/attachments/<plan id>/` in the repo. The goal or reply text gets one line per image with its full path on this PC, so the intake, the planner and the lead can read the file.
- **The panel.** The selected plan panel shows the images of the goal and of each reply as thumbnails. A click opens the image full size.
- **The upload.** It goes through the guarded POST routes of the board (origin and token), with a size limit. An image never ends up in a commit or a log line.

The two open points, settled from the code:

- **Can the sessions read an image path today? Only some of them.** Every session runs `claude -p` with the Read tool (`src/adapters/claude-code.ts`).
  - Three sessions run with the repo root as their working directory: the planner (`align` in `src/cmd/start.ts`), the plan review and the intake. They can read `<root>/.selfwind/attachments/...` today.
  - Three run elsewhere: builders in `.selfwind/scratch/<plan>-<task>`, and the reviewer and the re-plan lead in `.selfwind/work/<plan>` (`src/run.ts`). A read outside the working directory is refused in a `-p` session.
  - So this plan gives every session of a plan a Read allow rule for that plan's attachments folder, and nothing more.
- **How a plan names the images its builders need.** The lead copies the `Image: <full path>` line of each image a task needs into that task's `### <task id>` section, because a builder reads only its brief. The lead skill says so, and the builder skill says to read such a line with Read and never copy the file into the working directory.

Three smaller decisions:

- **Images of a New goal.** No plan id exists yet when the idea is posted. Its images are kept under `.selfwind/attachments/intake-<intake id>/`. On the yes, each goal written from that intake gets a copy under its own `<plan id>/` folder, and its goal file gets the lines.
- **Out of git, in any repo.** Every attachments folder holds a `.gitignore` with `*`, so git never sees an image, also in a repo whose own `.gitignore` does not name `.selfwind/`.
- **Reading an image from the board.** The full-size image comes from `GET /attachment`. Like `GET /plan`, it sits behind the host check of the board.

## Read first

A builder reads Goal, Read first, How it runs and its own task. Nothing else.

- The id of this plan is `0050-paste-images-on-the-board-the-owner`.

**Code rules for every task**

- TypeScript that Node 24 runs directly. No build step, no dependencies, nothing to install.
- Tests use `node:test` and `node:assert/strict`.
  - A test that builds fixtures builds them in a fresh directory under `os.tmpdir()` and removes it.
  - A test file imports nothing from another test file.
- **Test names.** Each test of a criterion, and each test a checkpoint's `use` runs, has a name that starts with the pattern of its command. Every pattern of this plan starts with `board image`. No other test name in that file contains that pattern.
- **Image fixtures** are built from bytes in the test, never written as base64 literals:
  - png: the 8 signature bytes `89 50 4E 47 0D 0A 1A 0A` and then zero bytes;
  - jpeg: `FF D8 FF` and then zero bytes;
  - webp: `RIFF`, 4 bytes, `WEBP`, and then zero bytes.
  - The test turns them into base64 at run time.
- No secret-shaped literal anywhere, tests included. Everything is in English.
- Image bytes and base64 data never go into a log line, an error reason or a ledger line.

**Work rules for every task**

- Cap every test run at 300 s. Run your own test files in full before you reply, and also `node --test test/plans-record.test.ts`. The driver runs the whole suite.
- Never start a real session. Never run `claude`, `npm`, `selfwind queue`, `selfwind start`, `selfwind run`, `selfwind plan`, `selfwind act` or `selfwind daemon` yourself. Tests that start the CLI or the daemon in a temp home and a temp repo, as the existing tests do, are fine.
- Never run `selfwind prove` on a plan file under `plans/` of your working directory. Try your pins with the pins command.
- A test that exists does not change, except where a task says so. New tests go at the end of their file.

**Plans ahead in the queue.** Plans 0044 (attach a repo), 0047 (question cards and the panel) and 0048 (short plan names) are ahead of this one. They change `src/board.ts`, `src/boardplan.ts`, `src/boardserver.ts`, `src/cmd/daemon.ts` and `src/cmd/start.ts`. Read each file as it stands when you build and add to it; this plan describes only what it adds. When 0047 has shipped, the plan text in the panel sits behind a `Show plan` toggle (`<details class="plan-text" data-keep="plan">`).

**Pinned lines.** `plans record` in `test/plans-record.test.ts` checks that each pinned text still stands exactly once in its file. This plan replaces no criterion. Every pinned text stays exactly once, and no new code writes one of them a second time. The pinned texts next to the changes:

- `src/boardserver.ts`:
  - `          changed();` (ten spaces);
  - `|| !timingSafeEqual(given, want)`;
  - `if (!allowedHost(req.headers.host))`;
  - `guarded((body) => intake(action, body), action !== 'list')` and `intake(action, body)`. No new code writes `intake(action, body)` again;
  - `for (const action of actions) {`;
  - `send(res, r.status, r.status === 200 ? HTML : TEXT, r.body);`. The attachment route does not write this line;
  - `routes.set('POST /reply'`;
  - `inflight.clear();`, `if (known) return known;`, `push(s, await fragmentOf(s.filter));`, `again = true; return;`.
- `src/boardreply.ts`: `  wake();` (two spaces) and `if (status.state === 'Shipped') return`.
- `src/board.ts`:
  - `postJson('/reply', {`;
  - `e.stopPropagation();`. It stands once: the image code never calls it;
  - `planClose.hidden = true;`;
  - `'X-Selfwind-Token': token`;
  - `{ id: rec.id, correction: area.value }`;
  - `setTimeout(intakes, 5000)`;
  - `pre.textContent = plain(rec.direction);`;
  - `if (e.key === 'Enter' && e.target.closest('article.card') === e.target) {`;
  - `<label class="hint" for="intake-idea">`.
- `design/project/Board.dc.html`: the `<textarea rows="3" placeholder="Add to this goal or plan, like a reply on a ticket." …></textarea>` line of the Reply box stays as it is.
- `src/boardplan.ts`:
  - `const items = replies.map((r) => {`;
  - `${escapeHtml(r.text)}</p></li>`. Images of a reply therefore stand between its meta line and its text;
  - `<dd data-num="touches">${s.touches}</dd>`;
  - `para.push(line.trim());`;
  - `const listed = repos.find((r) => sameRepo(r.path, repo));`;
  - `import { branchName, gitAsync } from './tree.ts';`.
  - The test `plan panel numbers` forbids the words `writeFileSync|appendFileSync|mkdirSync|renameSync|unlinkSync|rmSync|knock|endpoint` in the source of `src/boardplan.ts`, comments included.
- `src/cmd/daemon.ts`:
  - `answer: async (body) => boardAnswer(home, body, () => { daemon?.wake(); })`;
  - `, intake: intakes.handle,`;
  - `reply: async (body) => boardReply(home, body, () => { daemon?.wake(); }),`;
  - `, plan: async (repo, id) => planPanel(home, repo, id) });`;
  - `watched: () => boardDirs(home)`;
  - `boardHtml(await boardData(home), f)`.
- `src/intake.ts`:
  - `'## On the board', '', ...BOARD_FIRST]`;
  - `for (const goal of got.goals) {`;
  - `const listed = readRepos(home).find((r) => sameRepo(r.path, f.repo));`;
  - `role: 'lead', seat: { name: seat.name, dir: seat.dir }, deadlineMs`;
  - `const owner = answer === null ? 'Yes.' :`;
  - `{ state: 'waiting', error: \`the goals session ended`;
  - `let picked = pickModel(d.seats, read(ledger), d.now(), config.window_ms, models, 0);`.
- `src/cmd/start.ts`:
  - ``writeFileSync(join(opts.root, goalFile(planId)), `${goal}\n`);``. It stays as the write of a goal without images;
  - `if (isHighGoal(goal))`;
  - `log(readyLine(plan, await handOver(process.cwd())));`.
- `src/adapters/claude-code.ts`:
  - `if (seatDir) dirs.unshift(toRulePath(seatDir));`;
  - `'Read,Grep,Glob', '--permission-mode', 'dontAsk'`;
  - `'--no-session-persistence',`;
  - `const env = cleanEnv(`;
  - `{ CLAUDE_CONFIG_DIR: opts.seat.dir }`.
- `src/run.ts`:
  - the builder `const prompt = \`${skillBody('builder')}…` line;
  - ``prompt: `${skillBody('reviewer')}\n\n${reviewerBrief(planText(), cp.id, diff, said)}\n${shown}`,``;
  - `const [model, effort] = leads[picked.level];`;
  - `reviewLevel = picked.level;`;
  - `const task = st.tasks.find((x) => x.id === l.id) as State['tasks'][number];`;
  - `for (const t of tasks) addNote(t.id,`.
- `skills/lead/SKILL.md`: every line that `test/lead-limits.test.ts` and `test/action-found.test.ts` check stays where those tests want it.

**What exists**, read on 2026-12-03 with main at 956f6ea:

- **The guard (`src/boardserver.ts`).**
  - `guarded(handle, refresh)` checks origin, token and JSON type.
  - It reads the body up to `MAX_BODY` (65536) and gives 413 above that.
  - Routes: `POST /answer`, `POST /reply`, `POST /intake/<action>` and `GET /plan`. `send` writes a string body.
  - The existing test `server intake guard` in `test/boardserver.test.ts` posts `MAX_BODY + 1` bytes to every intake route, `new` included, and wants 413.
- **`boardReply` (`src/boardreply.ts`).**
  - It checks the exact keys `repo`, `plan` and `text`, then the plan id, the repo list and the plan state.
  - It calls `addReply(root, plan, text, now())` (`src/replies.ts`), which trims the text and throws `a reply needs a text` on a blank one. It throws `cannot read <file>: …` when the replies file of the plan (`repliesFile(plan)`) holds no valid list.
  - Then it calls `wake()`.
- **The intake (`src/intake.ts`).**
  - `boardIntake(home, 'new', body)` checks `strings(body, ['repo', 'idea'])`, which refuses an unknown key. It checks the idea with `textOf` (at most `MAX_IDEA` characters).
  - It then writes a record with a random hex `id` and starts the direction session with the repo root as `cwd`.
  - The prompt of the direction session ends with `BOARD_FIRST`; the prompt of the goals session holds `BOARD_GOALS`. The existing tests read the prompt a fake session got from its calls.
  - `goals()` writes each goal with `startGoal({ root, goal })`.
  - Goals from `goalsOf` are single-line strings.
- **`startGoal` (`src/cmd/start.ts`)** trims the goal, picks the plan id with `planIdFor(root, goal)`, and writes `plans/<id>.goal.txt`.
- **The panel (`src/boardplan.ts`).**
  - `planPanel` writes the title, the numbers, the `from` line, the checkpoints, `<div class="md">` and `repliesHtml(root, id)`.
  - Each reply is `<li class="reply-item" data-read=…><p class="reply-meta">…</p><p class="reply-text">…</p></li>`.
- **The page (`src/board.ts`).**
  - The New goal form is `#intake-form`, with a `textarea` and a `.refused` line.
  - The Reply box is `#reply-form`, with `#reply-text`, `.send` and `.refused`.
  - `postJson(path, body)` posts JSON with the token.
  - `boardRig()` in `test/board.test.ts` runs `SCRIPT` in a VM with fake elements. An unknown id gives `null`.
  - The existing test `ticket reply box` checks the posted body deep-equals `{ repo, plan, text }`.
  - The existing tests `board panel` and `board below` assert the whole `<aside id="plan" …>…</aside>` line, Reply box included, exactly.
- **The builder skill.** The existing test `builder skill: the file is this text, line for line` in `test/builder-skill.test.ts` holds the whole of `skills/builder/SKILL.md` as a list of lines.
- **Sessions.**
  - `startSession` in `src/adapters/claude-code.ts` passes `--settings` from `settingsFor(role, seatDir)`. That is `{ permissions: { deny } }`, plus `allow: ['Bash']` for a builder. `toRulePath` turns an absolute path into the `//` form of a rule.
  - `Start` in `src/run.ts` is the type of every session start.
  - `runPlan` starts builders with `cwd` the scratch folder, and the reviewer and the re-plan lead with `cwd` the work folder.

## Tasks

```json
[
  {"id":"t1","checkpoint":"c1","title":"The attachments folder, the image checks, the bigger body of the image routes, GET /attachment, and images on a reply","owns":["src/attachments.ts","test/attachments.test.ts","src/boardserver.ts","test/boardserver.test.ts","src/boardreply.ts","test/boardreply.test.ts"],"waits":[],"why":""},
  {"id":"t2","checkpoint":"c1","title":"Paste and drop in the Reply box, thumbnails in the panel, the attachment route in the daemon, and the artboards","owns":["src/board.ts","test/board.test.ts","src/boardplan.ts","test/boardplan.test.ts","src/cmd/daemon.ts","test/daemon-cmd.test.ts","design/project/Board.dc.html","design/project/Components.dc.html"],"waits":["t1"],"why":"It imports listImages and boardAttachment from src/attachments.ts of t1, and its entry test posts an image to the POST /reply route that t1 opens for images."},
  {"id":"t3","checkpoint":"c2","title":"Images on a New goal: kept with the intake, handed to each goal it writes, and pasted on the page","owns":["src/intake.ts","test/intake.test.ts","src/cmd/start.ts","test/start.test.ts","src/board.ts","test/board.test.ts","test/daemon-cmd.test.ts","design/project/Board.dc.html"],"waits":[],"why":""},
  {"id":"t4","checkpoint":"c2","title":"Every session of a plan may read its attachments folder, and the lead and builder skills say how a plan names its images","owns":["src/adapters/claude-code.ts","test/adapter.test.ts","src/run.ts","test/run.test.ts","skills/lead/SKILL.md","test/lead-limits.test.ts","skills/builder/SKILL.md","test/builder-skill.test.ts"],"waits":[],"why":""}
]
```

### t1

**`src/attachments.ts`** (new):

- **Constants.**
  - `IMAGE_TYPES`: `{ 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' }`.
  - `MAX_IMAGE_BYTES = 5 * 1024 * 1024`.
  - `MAX_IMAGES = 5`.
- `export interface Image { type: string; bytes: Buffer }`.
- `export function attachmentsDir(root: string, id: string): string`
  - It returns `resolve(root, '.selfwind', 'attachments', id)`.
  - It throws `invalid plan id: <id>` for an id that does not match `^[a-z0-9][a-z0-9.-]*$`.
- `export function readImages(value: unknown): Image[]` checks the `images` field of a request. `undefined` gives `[]`. Otherwise it throws with the first reason, never naming the data. The checks run in this order:
  1. not a list, or more than 5 items: `images must be a list of at most 5 images`;
  2. an item that is not an object with exactly the string keys `type` and `data`: `image <n> must hold exactly type and data`;
  3. a type outside `IMAGE_TYPES`: `image <n> is not png, jpeg or webp`;
  4. data longer than `4 * Math.ceil(MAX_IMAGE_BYTES / 3)` characters: `image <n> is larger than 5 MB`. This length check comes before the base64 check, so a long string is never scanned or decoded;
  5. data that is not strict base64 (`^[A-Za-z0-9+/]*={0,2}$` with a length that is a multiple of 4): `image <n> is not base64`;
  6. decoded bytes over `MAX_IMAGE_BYTES`: `image <n> is larger than 5 MB`;
  7. no bytes, or first bytes that do not match the type (png signature; jpeg `FF D8 FF`; webp `RIFF` at 0 and `WEBP` at 8): `image <n> does not match its type`.
  - `<n>` counts from 1.
- `export function saveImages(root: string, id: string, prefix: string, images: Image[]): string[]`
  - `prefix` matches `^(goal|idea|reply-\d+)$`, else it throws before it writes anything.
  - It makes `.selfwind/attachments/` with a file `.gitignore` holding `*\n` (written when missing), then the folder of the id.
  - It writes each image as `<prefix>-<n>.<ext>` with the flag `wx`, so it never writes over a file.
  - When a write throws, it removes the images it wrote in this call, keeps every file that was there before, and throws again.
  - It returns the absolute paths in order.
- `export function copyImages(root: string, id: string, prefix: string, from: string[]): string[]`. It works like `saveImages`, prefix check and undo included, with the bytes read from the given paths and the extension taken from each source name.
- `export function listImages(root: string, id: string): string[]`. These are the names in the folder of the id that match `^(goal|idea|reply-\d+)-[1-5]\.(png|jpg|webp)$`, sorted. It gives `[]` without the folder.
- `export function withImages(text: string, paths: string[]): string`. This is the trimmed text, then an empty line, then one line `Image: <path>` per path. Without paths it is the trimmed text; with a blank text it is the lines only.
- `export async function boardAttachment(home: string, repo: string | null, id: string | null, name: string | null): Promise<{ status: number; type: string; body: Buffer | string }>`. A refusal is `text/plain; charset=utf-8` with its reason.
  - A null value gives 400 `the request names repo, id and name`.
  - A bad id gives 400 `invalid plan id: <id>`.
  - A name outside the `listImages` pattern gives 400 `not an image name`, and no file is read.
  - A repo list that does not read gives 404 `cannot read the repo list: …`. An unlisted repo gives 404 `not on the repo list: <repo>`. Use `readRepos` and `sameRepo`, with the listed path as the root.
  - A missing file gives 404 `no such image`.
  - Otherwise it gives 200, the type from the extension, and the bytes.

**`src/boardserver.ts`:**

- **The body limit.** Export `MAX_IMAGE_BODY = 36 * 1024 * 1024`. The handler that `guarded` returns takes `(req, res, url)`. Its limit is `MAX_IMAGE_BODY` when `url.pathname` is `/reply` or `/intake/new`, else `MAX_BODY`, through a constant list of those two paths. The route lines stay as they are.
- **The attachment route.** Add `attachment?: (repo: string | null, id: string | null, name: string | null) => Promise<{ status: number; type: string; body: Buffer | string }>` to `BoardOptions`. When given, `GET /attachment` calls it with the three query values and writes its status and body. The headers are `Content-Type` (the type), `Cache-Control: no-store` and `X-Content-Type-Options: nosniff`.

**`src/boardreply.ts`:**

- **Shape.** The body holds `repo`, `plan` and `text`, and may hold `images`. Any other shape keeps the reason `the request names repo, plan and text`.
- **Order.** After the Shipped check:
  1. `readImages(body.images)`. Its throw is the reason.
  2. `const at = now()`, once.
  3. With images, `saveImages(root, plan, \`reply-${at}\`, images)`.
  4. `addReply(root, plan, withImages(text, paths), at)`.
  5. Then `wake()` as today.
- **On a throw.** A throw of `saveImages` is the reason; it has already removed what it wrote. When `addReply` throws, the files that `saveImages` returned are removed, and the throw is the reason. No `wake()` runs.
- **What follows.** A blank text with no image keeps the reason `a reply needs a text`. A blank text with images is kept as the image lines.

**Tests:**

- `test/attachments.test.ts`:
  - `board image files: the image checks, the names, the copy and the list`. It covers:
    - every reason of `readImages`: a sixth image, a gif type, bad base64, too large, empty, and bytes of a png sent as `image/jpeg`;
    - webp: a webp with `WEBP` at 8 is taken, and bytes with `RIFF` at 0 but no `WEBP` at 8, sent as `image/webp`, give `does not match its type`;
    - the order of the length check: a string of `!` characters one longer than `4 * Math.ceil(MAX_IMAGE_BYTES / 3)` gives `is larger than 5 MB`, not `is not base64`;
    - the prefixes: `saveImages` and `copyImages` with the prefixes `notes`, `reply-` and `../goal` throw and write no file;
    - `saveImages` names and `wx`;
    - the undo: with `goal-2.png` already in the folder, `saveImages` of two images throws, `goal-1.png` is gone, and the old `goal-2.png` still holds its bytes;
    - `copyImages`, `listImages` ignoring other names, and `withImages` with text, blank text and no paths.
  - `board image gitignore: a saved image is invisible to git in a repo without its own ignore file`. In a temp git repo with no `.gitignore`, after `saveImages`, `git status --porcelain --untracked-files=all` names nothing under `.selfwind/attachments`.
  - `board image serve: boardAttachment gives the bytes and type of a listed image and refuses null values, a bad id, a name outside the pattern, an unreadable repo list, an unlisted repo and a missing file`.
    - A null repo, id or name each gives 400 `the request names repo, id and name`.
    - The names `../ledger.jsonl`, `goal-1.gif` and `x.png` give 400 `not an image name`.
    - A repo list file in the temp home that holds `{` gives 404 with a reason that starts with `cannot read the repo list: `.
- `test/boardreply.test.ts`:
  - `board image reply: a reply with an image keeps it under the attachments folder of the plan and ends its text with the Image line of its full path`. The file has the posted bytes and the name `reply-<at>-1.png`. A reply with a blank text and one image is kept as the line only. `wake` ran once per reply.
  - `board image refused: a reply with a bad image is refused, and writes no image, no reply, no ledger line and no wake`. The cases are a gif, six images, an `images` that is not a list, and an item with an extra key.
  - `board image cleanup: when addReply throws after the images are saved, the reply is refused with its reason, its images are removed, and wake does not run`. The replies file of the plan (`repliesFile(plan)` under the repo) holds `{` before the post, and the reason starts with `cannot read `.
- `test/boardserver.test.ts`:
  - **The one existing test that changes.** In `server intake guard`, the `too large body` case posts `MAX_IMAGE_BODY + 1` bytes to `/intake/new` and still `MAX_BODY + 1` bytes to every other intake route. Import `MAX_IMAGE_BODY` next to `MAX_BODY`. Nothing else in that test changes.
  - `board image body: POST /reply and POST /intake/new take a body over MAX_BODY up to MAX_IMAGE_BODY, and POST /answer still gives 413 over MAX_BODY`.
  - `board image route: GET /attachment hands repo, id and name to its handler and sends the bytes with the type, no-store and nosniff, and POST /attachment is 405`.

### t2

Read first: `DESIGN.md`, `design/project/Board.dc.html`, `design/project/Components.dc.html`.

**`src/board.ts`:**

- **The page.** In `#reply-form`, after the textarea, add `<div id="reply-thumbs" class="thumbs" hidden></div>`.
- **`SCRIPT`: `imageBox(area, thumbs, refused)`.** A function the New goal form will reuse in c2. It keeps a list of `{ type, data, url }` and returns `{ images(), clear() }`. `images()` returns the list of `{ type, data }`.
  - **Paste.** `paste` on `area` takes the files of `e.clipboardData.items` whose `kind` is `file`. When one is an image it calls `e.preventDefault()`, so the text paste of a non-image stays as it is.
  - **Drop.** `dragover` on `area` calls `e.preventDefault()` when files are dragged (`e.dataTransfer.types` holds `Files`), and not otherwise. `drop` calls `e.preventDefault()` and takes `e.dataTransfer.files`.
  - **Checks**, before a `FileReader` reads anything:
    - a type outside png, jpeg and webp shows `Only png, jpeg or webp images.`;
    - over 5 MB shows `An image is at most 5 MB.`;
    - a sixth shows `At most 5 images per message.`
    - Each shows in `refused`, and that file is not added.
  - **Reading.** `FileReader.readAsDataURL` gives `url`. `data` is the part after the first comma.
  - **Drawing.** Each image is a `figure.thumb` with an `img` (`src` the data URL, `alt` `Image <n>`) and a `button.thumb-remove` (`type=button`, `aria-label` `Remove image <n>`, text `×`) that removes it. `thumbs.hidden` is true when the list is empty. Every node is made with `document.createElement`, and every value is set as a property, an attribute or `textContent`; `imageBox` never sets `innerHTML`.
- **The reply post** stays `postJson('/reply', { repo: asked.repo, plan: asked.id, text: replyText.value, images: … })`. `images` is the list when it is not empty, else `undefined`, so the JSON of a reply without images is what it was.
- **Clearing.** An ok reply, `select(card)` and `closePanel()` clear the images of the Reply box.
- **CSS**, from the tokens of `DESIGN.md`:
  - `.thumbs` wraps with gap 8px;
  - `.thumb` is a 64px square with a 3px paper border, radius 10px and hidden overflow;
  - `.thumb img` covers it;
  - `.thumb-remove` is a small round button at the top right;
  - the panel's `.images a.thumb` and `.reply-images a.thumb` are 96px.

**`src/boardplan.ts`:**

- **Goal images.** With `listImages(root, id)` names that start with `goal-`, write `<section class="images" aria-label="Images of the goal">`. It holds, for each name, `<a class="thumb" href="<src>" target="_blank" rel="noopener"><img src="<src>" alt="<name>" loading="lazy"></a>`.
  - `<src>` is `/attachment?repo=…&id=…&name=…`. Each value goes through `encodeURIComponent`, and the whole through `escapeHtml`.
  - It stands just before the plan text: before `<div class="md">`, or before 0047's `Show plan` toggle when that is there. In the `no plan and no goal file` case it stands after the `from` line.
- **Reply images.** The names that start with `reply-<at>-` of a reply go in a `<p class="reply-images">` of the same links, between its `reply-meta` and its `reply-text`.
- **No images** give no section and no `reply-images`.

**`src/cmd/daemon.ts`:** in the `startBoard({...})` call, between the `reply:` entry and ` plan:`, add `attachment: async (repo, id, name) => boardAttachment(home, repo, id, name),`.

**Artboards.**

- `Board.dc.html`:
  - The Reply box of the Selected plan panel gets a `data-part="thumbs"` element under its textarea, holding one thumbnail with its `×` remove button.
  - One reply in the Replies list gets a `class="reply-images"` element with one thumbnail.
  - The goal gets a `class="images"` element with two thumbnails.
- `Components.dc.html` gets the thumbnail: an element with `class="thumb"` that holds an element with `class="thumb-remove"`.

**Tests:**

- **The two existing tests that change.** `board panel` and `board below` in `test/board.test.ts` assert the whole aside line. In both, the expected line gets `<div id="reply-thumbs" class="thumbs" hidden></div>` between `</textarea>` and `<button type="submit" class="send">`, as the line stands when you build. Nothing else in them changes.
- `boardRig()` in `test/board.test.ts` grows `reply-thumbs` and a fake `FileReader` in the VM context. Its fake elements record each `innerHTML` they are given. Every other existing test passes unchanged.
- `test/board.test.ts`:
  - `board image paste: a pasted png and a dropped jpeg in the Reply box show as thumbnails, the remove button drops one, Send posts the rest as type and data, and an ok reply clears them`. It also checks:
    - a paste with no image file does not call `preventDefault`;
    - a `dragover` with files calls `preventDefault`, and one without files does not;
    - `reply-thumbs` is hidden before the first image, shown with one, and hidden again after the last is removed and after an ok reply;
    - each thumbnail's `img` has `alt` `Image <n>` and its button the `aria-label` `Remove image <n>`, and `reply-thumbs` and its children never got an `innerHTML`.
  - `board image limits: a gif, a file over 5 MB and a sixth image are refused with their line and add no thumbnail`.
  - `board image design: the Board artboard has the thumbnails in the Reply box, a reply and the goal, and the Components artboard has the thumbnail with its remove button`.
- `test/boardplan.test.ts`: `board image panel: the goal images stand before the plan text and each reply's images in its item, as links to the full image through /attachment, escaped, and a plan without images has neither`.
- `test/daemon-cmd.test.ts`: `board image entry: through the real daemon, a reply with an image posted as the board page posts it is kept outside git, shown in the panel, served full size, and never logged`, with `{ timeout: 120000 }`, built like `ticket reply entry`.
  - **Setup.** The repo has no `.gitignore` of its own.
  - **Refused.** A post without the token is 403 and writes no file.
  - **Kept.** A post with the token and one png gives 200. The reply ends with `Image: <path>`, and that file holds the posted bytes.
  - **Shown and served.** `/plan` holds an `<img` whose `src` is `/attachment?…name=reply-<at>-1.png`. A GET of that `src` gives 200, `image/png` and the same bytes.
  - **Outside git and logs.** `git status --porcelain --untracked-files=all` names nothing under `.selfwind/attachments`. The daemon log does not hold the base64 of the image.

### t3

Read first: `DESIGN.md`, `design/project/Board.dc.html`.

**`src/intake.ts`:**

- **`new`.** `images` is taken from the body before `strings(rest, ['repo', 'idea'])`, so other unknown keys are still refused. Then:
  1. `readImages` refuses before anything is written.
  2. The idea is checked by `textOf` as typed.
  3. With images, `saveImages(listed.path, \`intake-${id}\`, 'idea', images)`. The record's `idea` is `withImages(idea, paths)`.
  4. A throw of `saveImages` (which removes what it wrote) refuses the request with its reason, and nothing is added to `intake.json`.
- **`goals`.** The images of the intake are the paths of `listImages(rec.repo, \`intake-${rec.id}\`)` in their folder. Each goal is written with `startGoal({ root, goal, images })`.
- **The briefs.**
  - `BOARD_FIRST` gets one more line: ``A line `Image: <path>` in the idea names a screenshot of the owner: read that file with Read.``
  - `BOARD_GOALS` gets one more line: ``Leave the `Image: ` lines out of the goals: Selfwind adds the images of the idea to each goal.``

**`src/cmd/start.ts`:** `startGoal(opts: { root; goal; log?; images?: string[] })`.

- With images, it calls `copyImages(root, planId, 'goal', images)` after the plan id is picked. It then writes the goal file once, with the goal, an empty line and the image lines (`withImages`). This happens before the priority file and the log line.
- Without images, the pinned line writes the goal as today.

**`src/board.ts`:**

- The New goal form gets `<div id="intake-thumbs" class="thumbs" hidden></div>` after its textarea, with `imageBox(intakeIdea, intakeThumbs, intakeRefused)`.
- The post becomes `postJson('/intake/new', { repo: intakeSelect.value, idea: intakeIdea.value, images: … })`, with `undefined` when there is no image.
- An ok reply and Cancel clear the images.

**`design/project/Board.dc.html`:** the New goal panel gets a `data-part="intake-thumbs"` element under its textarea, with one thumbnail and its remove button.

**Tests:**

- `test/intake.test.ts`:
  - `board image new idea: an idea with an image keeps it under the intake folder and the record's idea ends with its Image line, and a bad image, an unknown key or a failed save is refused with no record and no file`.
    - A body with `repo`, `idea`, a good `images` and one more key `x` is refused with the reason of `strings`.
    - With `.selfwind/attachments` in the repo made a plain file before the post, the request is refused, `intake.json` holds no new record, and no image file exists.
  - `board image goals: each goal written from an intake with images gets them in its own plan folder and its goal file`. The fake goals session gives two goals.
  - `board image briefs: the prompt of the direction session holds the Image line of BOARD_FIRST and the prompt of the goals session holds the Image line of BOARD_GOALS`. Read both prompts from the calls of the fake session.
- `test/start.test.ts`: `board image goal file: startGoal with images copies them as goal-1 and goal-2 into the plan's attachments folder and writes the goal file once with the Image lines, and without images writes the goal as before`.
- `test/board.test.ts`:
  - Extend `boardRig()` with `intake-thumbs`; existing tests stay unchanged.
  - `board image new goal: a pasted png in the New goal text shows a thumbnail and is posted to /intake/new as type and data, an ok reply clears it so the next post has no images, and Cancel clears it`.
  - `board image intake design: the New goal panel of the Board artboard has a data-part intake-thumbs element under its textarea with a thumbnail and its remove button`.
- `test/daemon-cmd.test.ts`: `board image intake entry: through the real daemon, a new idea with an image posted as the board page posts it is kept under the intake folder outside git and listed with its Image line`, with `{ timeout: 120000 }`.
  - The daemon runs with PATH set to the directory of `git` only, so no `claude` can start. The test skips when a `claude`, `claude.exe`, `claude.cmd` or `claude.bat` stands in that directory, as `ticket reply carry entry` in `test/queue.test.ts` does.
  - `/intake/list` gives the record with its idea ending in `Image: <path of idea-1.png>`. The file holds the posted bytes. `git status --porcelain --untracked-files=all` names nothing under `.selfwind/attachments`.

### t4

**`src/adapters/claude-code.ts`:**

- `startSession` takes `read?: string[]`, and `settingsFor` takes it too.
- Each folder adds the allow rule `Read(<toRulePath(folder)>/**)`, after `Bash` for a builder.
- Without `read`, or with an empty list, the settings are the same text as today.
- Export `settingsFor` for the test.

**`src/run.ts`:**

- `Start` gets `read?: string[]`.
- A helper reads, at each session start, `attachmentsDir(root, planId)`. It gives `[that folder]` when it exists, else `undefined`.
- The builder, reviewer and re-plan lead starts pass it as `read`, each on a new line of its own.

**`skills/lead/SKILL.md`:** a new section `## Images` just before `## Plan rules`, with these two lines:

- ``A line `Image: <full path>` in the goal, a reply or an answer names a screenshot the owner pasted. Read that file with Read before you plan.``
- ``A builder reads only its brief: copy the `Image: ` line of each image a task needs into that task's `### <task id>` section. Never copy an image into the repo.``

**`skills/builder/SKILL.md`:** under `## Rules`, after the line `- No commit, no push, nothing outside the working directory, …`, add this line:

``- A line `Image: <full path>` in your brief names a screenshot of the owner: read that file with Read, and never copy it into your working directory.``

**Tests:**

- `test/adapter.test.ts`: `board image session read: a read folder adds its Read allow rule in the rule form of the harness, for a builder after Bash, and no read folder leaves the settings as they were`. Use a Windows-shaped and a posix-shaped path.
- `test/run.test.ts`: `board image run read: with an attachments folder of the plan, the builder, reviewer and re-plan lead sessions get it as read, and without it they get no read`. Build it like the existing run tests, with a fake start that records its options.
- `test/lead-limits.test.ts`: `board image lead skill: the section Images stands just before Plan rules with its two lines`.
- `test/builder-skill.test.ts`:
  - **The one existing test that changes.** In `builder skill: the file is this text, line for line`, the `SKILL` list gets the new Rules line, word for word, right after its `- No commit, no push, nothing outside the working directory, …` line. Nothing else in that list changes.
  - `board image builder skill: the rules of the builder skill say to read an Image line and never copy the file`.

## Checkpoints

```json
[
  {"id":"c1","title":"Images on a reply","delivers":"The Reply box of the selected plan takes pasted or dropped png, jpeg and webp images, at most 5 MB each and 5 per reply, shown as thumbnails with a remove button. Send posts them through the guarded POST /reply with a 36 MB body limit; each is kept under .selfwind/attachments/<plan id>/ behind a .gitignore of *, and the reply ends with an Image line per full path. The panel shows the goal and reply images as thumbnails that open full size through GET /attachment.","use":["node","--test","--test-name-pattern","board image entry","test/daemon-cmd.test.ts"],"status":"done","commit":"25dbd3ad4b387e4b7a578cbc8fbd40f71e52c776","evidence":"2026-12-03T20:13:57.039Z: 14 of 14 criteria proved. Tokens 7045034, wall clock 894 s, human touches 0. Levels: t1 haiku/low, t2 haiku/high, reviewer sonnet/medium."},
  {"id":"c2","title":"Images on a new goal, readable by every session of the plan","delivers":"The New goal text takes pasted or dropped images the same way; they are kept with the intake, named in the idea, and copied into the folder and goal file of each goal the intake writes. Builder, reviewer and re-plan lead sessions may read the attachments folder of their plan, the lead copies the Image line a task needs into its section, and the builder reads it.","use":["node","--test","--test-name-pattern","board image intake entry","test/daemon-cmd.test.ts"],"status":"done","commit":"d15b50dde8ab64769826d10a1ce1f23ab8ea16ae","evidence":"2026-12-03T20:24:03.750Z: 10 of 10 criteria proved. Tokens 5446728, wall clock 606 s, human touches 0. Levels: t3 haiku/high, t4 haiku/high, reviewer sonnet/medium."}
]
```

## How it runs

1. **c1.** t1 starts first. t2 waits for it, because it imports `listImages` and `boardAttachment` and its entry test posts an image to `POST /reply`. The `use` of c1 starts the real daemon in a temp home and posts a reply with an image as the board page does.
2. **c2.** t3 and t4 run side by side and share no file. Both use `src/attachments.ts` from c1. The `use` of c2 starts the real daemon with no `claude` on PATH and posts a new idea with an image.
3. The driver runs the proof and the whole suite after each checkpoint, including `plans record` for the pins.
4. The existing tests that change are named in their task: `server intake guard` (t1), `board panel` and `board below` (t2), and `builder skill: the file is this text, line for line` (t4). No other existing test changes.
5. This plan names no manual action: nothing in it needs a human.

## The proof

```json
[
  {"id":"board-image-files-type","task":"t1","claim":"An image whose first bytes do not match its type is refused.","test":["node","--test","--test-name-pattern","board image files","test/attachments.test.ts"],"mutation":{"file":"src/attachments.ts","intent":"Skip the check that the first bytes of an image match its type.","find":"if (!matches(","replace":"if (false && !matches("},"status":"passed","evidence":"2026-12-03T20:13:32.896Z test 130 ms, changed run exit 1"},
  {"id":"board-image-files-count","task":"t1","claim":"A request with more than 5 images is refused.","test":["node","--test","--test-name-pattern","board image files","test/attachments.test.ts"],"mutation":{"file":"src/attachments.ts","intent":"Set MAX_IMAGES to 6 instead of 5.","find":"export const MAX_IMAGES = 5;","replace":"export const MAX_IMAGES = 6;"},"status":"passed","evidence":"2026-12-03T20:13:33.151Z test 133 ms, changed run exit 1"},
  {"id":"board-image-gitignore","task":"t1","claim":"A saved image is invisible to git in a repo without its own ignore file.","test":["node","--test","--test-name-pattern","board image gitignore","test/attachments.test.ts"],"mutation":{"file":"src/attachments.ts","intent":"Leave out writing the .gitignore file of the attachments folder.","find":"if (!existsSync(ignore)) writeFileSync(ignore, '*\\n');","replace":"if (!existsSync(ignore)) void ignore;"},"status":"passed","evidence":"2026-12-03T20:13:33.519Z test 181 ms, changed run exit 1"},
  {"id":"board-image-serve","task":"t1","claim":"boardAttachment refuses a name outside the image pattern and reads no file for it.","test":["node","--test","--test-name-pattern","board image serve","test/attachments.test.ts"],"mutation":{"file":"src/attachments.ts","intent":"Skip the check of the name in boardAttachment.","find":"if (!NAME.test(name)) return fail(400, 'not an image name');","replace":"if (false) return fail(400, 'not an image name');"},"status":"passed","evidence":"2026-12-03T20:13:33.770Z test 124 ms, changed run exit 1"},
  {"id":"board-image-reply","task":"t1","claim":"A reply with an image keeps it under the attachments folder of the plan and ends its text with the Image line of its full path.","test":["node","--test","--test-name-pattern","board image reply","test/boardreply.test.ts"],"mutation":{"file":"src/boardreply.ts","intent":"Keep the reply with its typed text only, without the Image lines.","find":"addReply(root, plan, withImages(text, paths), at);","replace":"addReply(root, plan, text, at);"},"status":"passed","evidence":"2026-12-03T20:13:34.603Z test 481 ms, changed run exit 1"},
  {"id":"board-image-refused","task":"t1","claim":"A reply with a bad image is refused and writes nothing.","test":["node","--test","--test-name-pattern","board image refused","test/boardreply.test.ts"],"mutation":{"file":"src/boardreply.ts","intent":"Go on with no images when readImages throws instead of refusing the request.","find":"try { images = readImages(body.images); } catch (e) { return { ok: false, reason: (e as Error).message }; }","replace":"try { images = readImages(body.images); } catch { images = []; }"},"status":"passed","evidence":"2026-12-03T20:13:35.350Z test 413 ms, changed run exit 1"},
  {"id":"board-image-cleanup","task":"t1","claim":"When addReply throws after the images are saved, the images of that reply are removed.","test":["node","--test","--test-name-pattern","board image cleanup","test/boardreply.test.ts"],"mutation":{"file":"src/boardreply.ts","intent":"Leave out removing the saved images when addReply throws.","find":"for (const p of paths) rmSync(p, { force: true });","replace":"for (const p of paths) void p;"},"status":"passed","evidence":"2026-12-03T20:13:35.991Z test 323 ms, changed run exit 1"},
  {"id":"board-image-body","task":"t1","claim":"POST /reply takes a body over MAX_BODY up to MAX_IMAGE_BODY.","test":["node","--test","--test-name-pattern","board image body","test/boardserver.test.ts"],"mutation":{"file":"src/boardserver.ts","intent":"Leave /reply out of the paths that get MAX_IMAGE_BODY.","find":"IMAGE_PATHS.includes(url.pathname)","replace":"IMAGE_PATHS.includes('/none')"},"status":"passed","evidence":"2026-12-03T20:13:36.448Z test 304 ms, changed run exit 1"},
  {"id":"board-image-route","task":"t1","claim":"GET /attachment sends the image with nosniff.","test":["node","--test","--test-name-pattern","board image route","test/boardserver.test.ts"],"mutation":{"file":"src/boardserver.ts","intent":"Leave the X-Content-Type-Options header out of the attachment route.","find":"'X-Content-Type-Options': 'nosniff'","replace":"'X-Content-Type-Options': 'none'"},"status":"passed","evidence":"2026-12-03T20:13:36.734Z test 143 ms, changed run exit 1"},
  {"id":"board-image-paste","task":"t2","claim":"Send in the Reply box posts the pasted images as type and data.","test":["node","--test","--test-name-pattern","board image paste","test/board.test.ts"],"mutation":{"file":"src/board.ts","intent":"Post the reply with images always undefined.","find":"images: images.length > 0 ? images : undefined,","replace":"images: undefined,"},"status":"passed","evidence":"2026-12-03T20:13:37.022Z test 140 ms, changed run exit 1"},
  {"id":"board-image-limits","task":"t2","claim":"A file over 5 MB adds no thumbnail and shows its line.","test":["node","--test","--test-name-pattern","board image limits","test/board.test.ts"],"mutation":{"file":"src/board.ts","intent":"Skip the size check in imageBox.","find":"if (file.size > MAX_BYTES) return refuse('An image is at most 5 MB.');","replace":"if (file.size < 0) return refuse('An image is at most 5 MB.');"},"status":"passed","evidence":"2026-12-03T20:13:37.335Z test 155 ms, changed run exit 1"},
  {"id":"board-image-panel","task":"t2","claim":"The panel shows the goal images as links to the full image through /attachment.","test":["node","--test","--test-name-pattern","board image panel","test/boardplan.test.ts"],"mutation":{"file":"src/boardplan.ts","intent":"Leave the images of the goal out of the panel.","find":"const names = listImages(root, id).filter((n) => n.startsWith('goal-'));","replace":"const names: string[] = [];"},"status":"passed","evidence":"2026-12-03T20:13:38.840Z test 798 ms, changed run exit 1"},
  {"id":"board-image-design","task":"t2","claim":"The Reply box of the Board artboard shows a thumbnail with its remove button.","test":["node","--test","--test-name-pattern","board image design","test/board.test.ts"],"mutation":{"file":"design/project/Board.dc.html","intent":"Drop the data-part thumbs attribute from the Reply box of the artboard.","find":"data-part=\"thumbs\"","replace":"data-part=\"none\""},"status":"passed","evidence":"2026-12-03T20:13:39.134Z test 139 ms, changed run exit 1"},
  {"id":"board-image-entry","task":"t2","claim":"Through the real daemon a reply with an image is kept outside git, shown in the panel and served full size.","test":["node","--test","--test-name-pattern","board image entry","test/daemon-cmd.test.ts"],"mutation":{"file":"src/cmd/daemon.ts","intent":"Start the board without the attachment handler, so GET /attachment is not found.","find":"attachment: async (repo, id, name) => boardAttachment(home, repo, id, name),","replace":"attachmentOff: async (repo, id, name) => boardAttachment(home, repo, id, name),"},"status":"passed","evidence":"2026-12-03T20:13:40.871Z test 866 ms, changed run exit 1"},
  {"id":"board-image-new-idea","task":"t3","claim":"A new idea with an image keeps it under the intake folder and names it in the idea.","test":["node","--test","--test-name-pattern","board image new idea","test/intake.test.ts"],"mutation":{"file":"src/intake.ts","intent":"Keep the idea of the record without the Image lines.","find":"const idea = withImages(typed, paths);","replace":"const idea = typed;"},"status":"passed","evidence":"2026-12-03T20:23:42.575Z test 176 ms, changed run exit 1"},
  {"id":"board-image-goals","task":"t3","claim":"Each goal written from an intake with images gets them.","test":["node","--test","--test-name-pattern","board image goals","test/intake.test.ts"],"mutation":{"file":"src/intake.ts","intent":"Call startGoal without the images of the intake.","find":"plans.push((await startGoal({ root, goal, images })).plan);","replace":"plans.push((await startGoal({ root, goal })).plan);"},"status":"passed","evidence":"2026-12-03T20:23:42.946Z test 183 ms, changed run exit 1"},
  {"id":"board-image-briefs","task":"t3","claim":"The goals session is told to leave the Image lines out of the goals.","test":["node","--test","--test-name-pattern","board image briefs","test/intake.test.ts"],"mutation":{"file":"src/intake.ts","intent":"Drop the line about the Image lines from BOARD_GOALS.","find":"Leave the `Image: ` lines out of the goals","replace":"Keep the `Image: ` lines in the goals"},"status":"passed","evidence":"2026-12-03T20:23:43.325Z test 188 ms, changed run exit 1"},
  {"id":"board-image-goal-file","task":"t3","claim":"startGoal with images copies them into the plan folder and writes their Image lines into the goal file.","test":["node","--test","--test-name-pattern","board image goal file","test/start.test.ts"],"mutation":{"file":"src/cmd/start.ts","intent":"Write the goal file of a goal with images without the Image lines.","find":"else writeFileSync(join(opts.root, goalFile(planId)), `${withImages(goal, kept)}\\n`);","replace":"else writeFileSync(join(opts.root, goalFile(planId)), `${goal}\\n`);"},"status":"passed","evidence":"2026-12-03T20:23:43.704Z test 187 ms, changed run exit 1"},
  {"id":"board-image-new-goal","task":"t3","claim":"The New goal form posts its pasted images to /intake/new.","test":["node","--test","--test-name-pattern","board image new goal","test/board.test.ts"],"mutation":{"file":"src/board.ts","intent":"Post the new idea with images always undefined.","find":"idea: intakeIdea.value, images: images.length > 0 ? images : undefined })","replace":"idea: intakeIdea.value, images: undefined })"},"status":"passed","evidence":"2026-12-03T20:23:44.010Z test 147 ms, changed run exit 1"},
  {"id":"board-image-intake-entry","task":"t3","claim":"Through the real daemon a new idea with an image is kept outside git and listed with its Image line.","test":["node","--test","--test-name-pattern","board image intake entry","test/daemon-cmd.test.ts"],"mutation":{"file":"src/intake.ts","intent":"Refuse every request to new that holds images.","find":"const images = readImages(rawImages);","replace":"const images = readImages(rawImages); if (images.length > 0) throw new Refusal('no images here');"},"status":"passed","evidence":"2026-12-03T20:23:45.390Z test 696 ms, changed run exit 1"},
  {"id":"board-image-session-read","task":"t4","claim":"A read folder adds its Read allow rule to the settings of the session.","test":["node","--test","--test-name-pattern","board image session read","test/adapter.test.ts"],"mutation":{"file":"src/adapters/claude-code.ts","intent":"Leave the Read allow rules of the read folders out of the settings.","find":", ...read.map((d) => `Read(${toRulePath(d)}/**)`)];","replace":"];"},"status":"passed","evidence":"2026-12-03T20:23:45.777Z test 190 ms, changed run exit 1"},
  {"id":"board-image-run-read","task":"t4","claim":"A builder session of a plan with an attachments folder gets that folder as read.","test":["node","--test","--test-name-pattern","board image run read","test/run.test.ts"],"mutation":{"file":"src/run.ts","intent":"Pass no read folder to the builder sessions.","find":"read: folder,","replace":"read: undefined,"},"status":"passed","evidence":"2026-12-03T20:23:50.855Z test 3354 ms, changed run exit 1"},
  {"id":"board-image-lead-skill","task":"t4","claim":"The lead skill says to copy the Image line a task needs into its section.","test":["node","--test","--test-name-pattern","board image lead skill","test/lead-limits.test.ts"],"mutation":{"file":"skills/lead/SKILL.md","intent":"Drop the line that tells the lead to copy the Image line into the task section.","find":"copy the `Image: ` line of each image a task needs into that task's `### <task id>` section.","replace":"pass the owner's words along."},"status":"passed","evidence":"2026-12-03T20:23:51.071Z test 107 ms, changed run exit 1"},
  {"id":"board-image-builder-skill","task":"t4","claim":"The builder skill says to read an Image line with Read.","test":["node","--test","--test-name-pattern","board image builder skill","test/builder-skill.test.ts"],"mutation":{"file":"skills/builder/SKILL.md","intent":"Drop the rule about the Image line from the builder skill.","find":"read that file with Read, and never copy it into your working directory.","replace":"read that file as the owner wrote it."},"status":"passed","evidence":"2026-12-03T20:23:51.284Z test 106 ms, changed run exit 1"}
]
```

## Review and hand over

The reviewer checks these things:

- **The routes.**
  - `POST /reply` and `POST /intake/new` stay behind `guarded` (host, origin, token and JSON type) and are the only routes with `MAX_IMAGE_BODY`.
  - `POST /answer` keeps `MAX_BODY`.
  - `GET /attachment` reads only names that match the pattern, in a listed repo, with nosniff.
- **The images.**
  - Every image is checked by type, size, count and first bytes before anything is written.
  - A failed save or a failed reply leaves no image of that request behind.
  - Every attachments folder has its `.gitignore` of `*`.
  - No commit path, log line, ledger line or error reason holds image data.
- **The page.**
  - Thumbnails and their alt texts are set as elements and text, never as HTML from outside.
  - A reply or idea without images posts the same JSON as before.
- **Sessions.** The Read allow rule names only the attachments folder of the session's own plan, and settings without it are the same text as before.
- **Pins and design.**
  - Every pinned text under Read first still stands exactly once.
  - The artboards show the thumbnails as the code does.
  - The entry tests start no real session.
  - Only the existing tests named in How it runs changed, and only as their task says.

Hand over:

- Paste or drop a screenshot into the Reply box or the New goal text, look at the thumbnail, and Send. The reply ends with `Image: <full path>`. The panel shows the thumbnail, and a click opens it full size.
- The images live in `.selfwind/attachments/` of the repo and never show in `git status`.
- A webp image is kept and shown like the others. Whether a session's Read tool reads webp depends on the harness; png and jpeg are known to work.
