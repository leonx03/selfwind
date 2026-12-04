# Keep the line breaks of the idea in the intake card

## Goal

While an intake runs, the board shows an intake card with the owner's idea. Today `recordOf` in `src/board.ts` puts the whole idea into one bold `p.intake-idea` with `plain(rec.idea)`. The `.intake-idea` style has no `white-space` rule, so every line break and blank line collapses. The `Image: <path>` lines that `withImages` in `src/attachments.ts` adds for each pasted screenshot then run on after the last word. After this change the card keeps the idea's line breaks and blank lines, using `white-space: pre-line` like `.direction` does. The card also takes the `Image:` lines out of the text and shows each screenshot on its own row as a thumbnail. It reuses the existing `.images` / `.thumb` style and the existing `GET /attachment` route, which already serves `idea-N` images from the intake's `intake-<id>` folder. The open point is settled as advised: thumbnails. This plan leaves alone the direction view of a waiting intake, the New goal form and its thumbnails, how the idea is stored or sent to the intake session, and the styling of the rest of the board. It works when a running intake card shows two paragraphs on their own lines with space between them and the screenshot as a thumbnail on its own row, and when `npm test` passes with new board tests for both.

## Read first

- `src/board.ts`: the CSS line `.intake-idea { … }` (around line 414), the existing `.images a.thumb` and `.thumb` rules (lines 344–348), and in `SCRIPT` the helpers `el`, `plain` and `nameOf`, plus `recordOf` (around line 1008, with `var view = …` at line 1014).
- `src/boardplan.ts` `thumbsHtml`: the URL shape of a thumbnail is `/attachment?repo=<root>&id=<id>&name=<name>`, with each part passed through `encodeURIComponent`.
- `src/attachments.ts`: `withImages` writes the typed text, a blank line, then one `Image: <full path>` line per image. `NAME` accepts `idea-[1-5].(png|jpg|webp)`.
- `src/intake.ts` line 432: intake images are saved under the id `intake-<rec.id>` with the prefix `idea`, in the listed repo `rec.repo`.
- `test/board.test.ts`: `fakeNode`, `domNode`, `boardRig`, `intakeRec`, `drawList`, `classed`, `treeOf`, and the tests `board intake text`, `board look two` and `glance direction view: a waiting JSON direction draws its blocks in order, and a text direction stays plain`.
- Pinned lines:
  - `box.appendChild(el('p', 'intake-idea', plain(rec.idea)));` is pinned by criterion `board-intake-idea` of `plans/0042-bug-the-board-page-does-not-follow-the.md`. t1 changes this line and adds the Replaced line to that file.

## Tasks

```json
[
  {"id":"t1","checkpoint":"c1","title":"The intake card keeps the idea's line breaks and shows its images as thumbnails","owns":["src/board.ts","test/board.test.ts","design/project/Board.dc.html","plans/0042-bug-the-board-page-does-not-follow-the.md"],"waits":[],"why":"The style, the script, its tests, the artboard and the replaced pin all change together in one commit."}
]
```

### t1

Read first: `DESIGN.md`, `design/project/Board.dc.html`

Image: C:\src\selfwind\.selfwind\attachments\0052-keep-line-breaks-idea\goal-1.png

**CSS in `src/board.ts`.** Replace the `.intake-idea` line with exactly this line:

`.intake-idea { font-size: 18px; font-weight: 800; line-height: 1.25; white-space: pre-line; margin: 0; }`

The thumbnails use the existing `.images` and `.images a.thumb` rules.

**Script in `src/board.ts` (inside `SCRIPT`, which is a list of quoted JS lines; mind the escaping of backslashes and quotes).**

- Add `function ideaParts(idea)`. It returns `{ text: string, names: string[] }`.
  - Split `plain(idea)` on `'\n'`.
  - A line that matches `/^Image: .*[\\/](idea-[1-5]\.(png|jpg|webp))$/` adds its file name (the first group) to `names`. It does not go into the text.
  - Every other line is kept, in order, so blank lines between paragraphs stay.
  - `text` is the kept lines joined with `'\n'`, with trailing whitespace removed (`replace(/\s+$/, '')`).
  - An `Image:` line whose file name does not match stays in the text unchanged.
- Add `function ideaImages(rec, names)`. It returns an `el('div', 'images')` that holds one link per name, in order:
  - The link is `el('a', 'thumb')`, with `href` set by `setAttribute` to `'/attachment?repo=' + encodeURIComponent(rec.repo) + '&id=' + encodeURIComponent('intake-' + rec.id) + '&name=' + encodeURIComponent(name)`, `target` `_blank` and `rel` `noopener`.
  - Inside the link goes `el('img')`, with `src` set to the same URL, `alt` set to the name and `loading` set to `lazy`, all through `setAttribute`.
  - No `innerHTML` anywhere.
- In `recordOf`, inside `if (view === null) { … }`, replace the pinned line with:
  - `var idea = ideaParts(rec.idea);`
  - `box.appendChild(el('p', 'intake-idea', idea.text));`
  - `if (idea.names.length > 0) box.appendChild(ideaImages(rec, idea.names));`
  
  The repo chip stays first. The waiting direction view (`view !== null`) does not change.

**Tests in `test/board.test.ts`.**

- `board look two`: the `.intake-idea` line becomes the new line above.
- `board intake text` stays as it is: idea `hostile` still gives `head[1]`, a `p` with class `intake-idea`, text `hostile` and `innerHTML` `''`.
- `glance direction view: a waiting JSON direction draws its blocks in order, and a text direction stays plain` stays as it is and still passes. It already checks that a waiting JSON direction draws the direction view with no `p.intake-idea`.
- New test `board intake idea breaks`:
  - `drawList` with `intakeRec({ id: 'k1', idea: 'first line\nsecond line\n\nnext paragraph' })`.
  - The record's `p.intake-idea` has `textContent` exactly `'first line\nsecond line\n\nnext paragraph'`.
  - `pageHtml('tok').split('\n')` holds the new `.intake-idea` line exactly once. That line contains `white-space: pre-line;`.
- New test `board intake idea images`:
  - `drawList` with `intakeRec({ id: 'k2', idea: 'two\n\nparas\n\nImage: C:\\r\\.selfwind\\attachments\\intake-k2\\idea-1.png\nImage: C:\\r\\.selfwind\\attachments\\intake-k2\\idea-2.png' })`.
  - `p.intake-idea` text is `'two\n\nparas'`.
  - No node's text contains `Image:`.
  - There is one `div.images` after the `p.intake-idea` among the box's kids, and it holds two `a.thumb`.
  - The first link's `href` is `/attachment?repo=C%3A%5Cr&id=intake-k2&name=idea-1.png`, with `target` `_blank` and `rel` `noopener`. Its `img` child has the same `src`, `alt` `idea-1.png` and `loading` `lazy`.
  - Every node's `innerHTML` is `''`.
  - A record whose idea has no `Image:` line has no `div.images`.
  - A record with idea `'note\nImage: C:\\r\\notes.txt'` keeps the unmatched line: its `p.intake-idea` text is exactly `'note\nImage: C:\\r\\notes.txt'`, and it has no `div.images`.
  - A waiting record with `direction: JSON.stringify({ title: 't', summary: 's' })` and the same two-image idea as `k2` still draws the direction view: its box has a `dir-title`, no `p.intake-idea` and no `div.images`.

**Artboard `design/project/Board.dc.html`.**

- On the idea span of the current intake (line 87, `font-size: 18px; line-height: 1.25`), add `white-space: pre-line` to its style.
- Right after that span, add `<div data-part="idea-images" style="display: flex; flex-wrap: wrap; gap: 8px">`. It holds one 96 px example thumb in the style of the existing `intake-thumbs` thumb (3 px `#FFF8EE` border, 10 px corners, `#1D1A3A` ground), without the remove button.

**Plan 0042.** Add this line to its existing `## Replaced` section, after the line that is already there:

`- board-intake-idea, replaced by 0052-keep-line-breaks-idea: An intake record shows the idea's text without its Image lines as text in a bold paragraph after the repo chip, keeping its line breaks, followed by a thumbnail for each Image line.`

## Checkpoints

```json
[
  {"id":"c1","title":"The intake card keeps line breaks and shows screenshots as thumbnails","delivers":"A running intake card shows the idea's paragraphs on their own lines with blank-line spacing, and each pasted screenshot as a thumbnail on its own row instead of an Image line in the text.","use":["node","--test","--test-name-pattern","board intake idea","test/board.test.ts"],"status":"done","commit":"d8c76b1b08d022e7a4dc1cb6228cb4d4568f4b43","evidence":"2026-12-04T09:07:06.599Z: 2 of 2 criteria proved. Tokens 1386802, wall clock 882 s, human touches 0. Levels: t1 haiku/high, reviewer sonnet/medium."}
]
```

## How it runs

There is one checkpoint with one task. t1 changes the CSS line and the script in `src/board.ts`, updates and adds tests in `test/board.test.ts`, updates the board artboard, and adds the Replaced line to plan 0042, all in one commit. Nothing is stored or sent differently: `rec.idea` stays the same text, and only `recordOf` changes how it is drawn. The thumbnails load through the existing `GET /attachment` route, which already accepts the id `intake-<id>` and names like `idea-1.png` for a listed repo. No human action is needed.

## The proof

```json
[
  {"id":"intake-idea-breaks","task":"t1","claim":"The intake card's idea paragraph keeps its line breaks and blank lines through white-space pre-line.","test":["node","--test","--test-name-pattern","board intake idea breaks","test/board.test.ts"],"mutation":{"file":"src/board.ts","intent":"Drop white-space: pre-line from the .intake-idea CSS line.","find":"line-height: 1.25; white-space: pre-line; margin: 0; }","replace":"line-height: 1.25; margin: 0; }"},"status":"passed","evidence":"2026-12-04T09:06:56.997Z test 201 ms, changed run exit 1"},
  {"id":"intake-idea-images","task":"t1","claim":"The Image lines of an idea leave the text and show as thumbnail links to /attachment for the intake's folder.","test":["node","--test","--test-name-pattern","board intake idea images","test/board.test.ts"],"mutation":{"file":"src/board.ts","intent":"In recordOf, put plain(rec.idea) in the intake-idea paragraph instead of idea.text.","find":"el('p', 'intake-idea', idea.text)","replace":"el('p', 'intake-idea', plain(rec.idea))"},"status":"passed","evidence":"2026-12-04T09:06:57.315Z test 156 ms, changed run exit 1"}
]
```

## Review and hand over

- Does `.intake-idea` hold `white-space: pre-line`?
- Is every node of the intake card built with `el` and `setAttribute`, with no `innerHTML`?
- Does the thumbnail URL follow `thumbsHtml` (repo, `intake-<id>`, name, each through `encodeURIComponent`), and do the link and image carry `rel="noopener"` and `loading="lazy"`?
- Does an `Image:` line whose file name does not match stay in the text?
- Does a waiting intake with a JSON direction still draw the direction view, with no `p.intake-idea` and no `div.images`?
- Do the New goal form, its thumbnails, and the idea stored in the intake record stay unchanged?
- Is the pinned line of 0042 replaced, with the Replaced line in `plans/0042-bug-the-board-page-does-not-follow-the.md` in the same commit?
- Does the artboard show the idea with `white-space: pre-line` and an image row?
- Does `npm test` pass?
