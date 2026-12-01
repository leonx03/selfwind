# Plan 0022: the README opens with a logo and a drawing of the board

## Goal

The README shows what Selfwind is before a visitor reads a line. Today it is 57 lines of text with no picture. The owner chose on 2026-12-01: a logo that is the rotor of a self-winding watch, the half weight that swings and winds the spring, and one drawing of our own at the top, the board with its four states. This plan adds four small SVG files under `docs/img/`: the logo and the drawing, each once for the light page of GitHub and once for its dark page. The README opens with the logo and the name, and shows the drawing under its first paragraph. The rotor of the logo swings and comes to rest; a reader who asked their system for less motion sees it stand still. It works when the page of the repo on GitHub shows the logo above the name and the drawing under the first paragraph, on the light and on the dark page. The rest of the README does not change: the short README with a folder `docs/`, the other drawings and the recording of a terminal are plans of their own.

## Read first

A builder reads Goal, Read first, How it runs and its own task. Nothing else.

- Code rules for every task:
  - TypeScript that Node 24 runs directly. No build step, no dependencies, nothing to install. Nothing checks the types, so write them right yourself.
  - Erasable syntax only: no `enum`, no `namespace`, no parameter properties, no decorators.
  - Imports carry the `.ts` extension. Type-only imports use `import type`.
  - Tests use `node:test` and `node:assert/strict`.
  - The name of a criterion's test contains the pattern from its `test` command, and no other test in that file does.
  - No secret-shaped literal in the repo, tests included.
  - Everything in the repo is in English.
- Work rules for every task:
  - This plan gives every file in full. Where it says "exactly the text below" or "copy it", write those lines as they stand: the pins change them, and the files were tried as they stand. Do not improve them, reorder them or add to them. An SVG file is text: write it with your file tool, line for line, and end it with one line break.
  - Cap every test run at 300 s (`timeout 300 node --test ...`).
  - Run your own test file in full before you reply, not only the tests your criteria name. It takes less than a second. The driver runs the whole suite.
  - No test starts a real session of the harness, and neither do you: never run `claude`, and never run `selfwind queue`, `selfwind start`, `selfwind daemon`, `selfwind run`, `selfwind session`, `selfwind seats --fresh` or `selfwind demo`. The driver runs the `use` command of the checkpoint; you do not.
  - No test that exists today is changed, renamed or removed. The three test files of this plan are new.
  - Every line under "Pinned lines" stays in its file exactly as it is, exactly once.
- Pinned lines, by file:
  - `README.md`: `writes a goal down for the queue and starts nothing itself`, `writes the answer to a parked question down and starts nothing itself`, `exits with code 3`, `Only one daemon runs at a time.`, `with the branch that is checked out in it at that moment`, `and at once when`, `with every open question, its recommendation and the command that answers it.`, `asks each login first, with one short session per seat`, `` and it prints one line per pin: `PASS` ``, `nobody reads the rewrite`, `runs one session on the free seat whose login has the most room, and logs`, `The fuller of the two counts, and a window whose reset has passed counts as empty.`
- What exists, read on 2026-12-01:
  - `README.md` starts with the line `# Selfwind`, then an empty line, then one line that starts with `An open-source software factory you attach to an existing repo. `, then an empty line, then the line `It is measured on three things: usage, time and autonomy.` No other line of it starts with `# `. It has 57 lines.
  - There is no folder `docs/` in the repo. `.gitattributes` gives every text file line breaks of one character, and an SVG file is a text file.
  - Outside this repo, read by the plan session on 2026-12-01 and held by no test: the READMEs of other repos on GitHub show a logo with `<picture>`, a `<source>` with `media="(prefers-color-scheme: dark)"` for the dark page and an `<img>`, inside a `<p align="center">`. GitHub sends a raw SVG file with a header that allows a `<style>` inside the file and nothing from outside it: no font, no script, no other file. So the logo holds its swing in a `<style>`, and the drawing of the board uses no `<style>` at all. Whether the swing shows on the page of the repo is seen after the ship.
- The first try of these files, on this PC on 2026-12-01, failed the plan review before anything was built. The SVG files and the pins are as they were tried. The test files gained checks since then, so the suite numbers of that try no longer hold: the driver runs the tests and the whole suite again. The suite ran with a home directory of its own in which no harness is logged in.

## Tasks

```json
[
  {"id":"t1","checkpoint":"c1","title":"The logo, for the light and the dark page","owns":["docs/img/logo-light.svg","docs/img/logo-dark.svg","test/logo.test.ts"],"waits":[],"why":""},
  {"id":"t2","checkpoint":"c1","title":"The drawing of the board, for the light and the dark page","owns":["docs/img/board-light.svg","docs/img/board-dark.svg","test/board-drawing.test.ts"],"waits":[],"why":""},
  {"id":"t3","checkpoint":"c1","title":"The README opens with the logo and shows the drawing of the board","owns":["README.md","test/readme-top.test.ts"],"waits":[],"why":""}
]
```

### t1

The logo: a ring, the rotor as a half disc in it, and a hub. Three new files.

**`docs/img/logo-light.svg`** is new and is exactly the text below. Copy it; change no line.

```svg
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="128" height="128" role="img" aria-labelledby="title">
  <title id="title">Selfwind</title>
  <style>
    .rotor { transform-origin: 32px 32px; animation: settle 9s ease-in-out infinite; }
    @keyframes settle {
      0% { transform: rotate(0deg); }
      5% { transform: rotate(-62deg); }
      13% { transform: rotate(46deg); }
      20% { transform: rotate(-32deg); }
      27% { transform: rotate(21deg); }
      33% { transform: rotate(-12deg); }
      38% { transform: rotate(6deg); }
      43% { transform: rotate(-2deg); }
      48%, 100% { transform: rotate(0deg); }
    }
    @media (prefers-reduced-motion: reduce) { .rotor { animation: none; } }
  </style>
  <circle cx="32" cy="32" r="27" fill="none" stroke="#1F2328" stroke-width="3.5"/>
  <path class="rotor" fill="#24478F" d="M11.5 32 A20.5 20.5 0 0 0 52.5 32 H33.9 A1.9 1.9 0 0 1 30.1 32 Z"/>
  <circle cx="32" cy="32" r="3.7" fill="none" stroke="#1F2328" stroke-width="3.6"/>
</svg>
```

**`docs/img/logo-dark.svg`** is new and is exactly the text below. It is the light file with two colours changed: `#1F2328` is `#E6EDF3` here, in two places, and `#24478F` is `#8FB0F0`, in one place. Copy it; change no line.

```svg
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="128" height="128" role="img" aria-labelledby="title">
  <title id="title">Selfwind</title>
  <style>
    .rotor { transform-origin: 32px 32px; animation: settle 9s ease-in-out infinite; }
    @keyframes settle {
      0% { transform: rotate(0deg); }
      5% { transform: rotate(-62deg); }
      13% { transform: rotate(46deg); }
      20% { transform: rotate(-32deg); }
      27% { transform: rotate(21deg); }
      33% { transform: rotate(-12deg); }
      38% { transform: rotate(6deg); }
      43% { transform: rotate(-2deg); }
      48%, 100% { transform: rotate(0deg); }
    }
    @media (prefers-reduced-motion: reduce) { .rotor { animation: none; } }
  </style>
  <circle cx="32" cy="32" r="27" fill="none" stroke="#E6EDF3" stroke-width="3.5"/>
  <path class="rotor" fill="#8FB0F0" d="M11.5 32 A20.5 20.5 0 0 0 52.5 32 H33.9 A1.9 1.9 0 0 1 30.1 32 Z"/>
  <circle cx="32" cy="32" r="3.7" fill="none" stroke="#E6EDF3" stroke-width="3.6"/>
</svg>
```

**`test/logo.test.ts`** is new and is exactly the code below. Copy it; change no line.

```ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const file = (name: string): string => readFileSync(new URL(`../docs/img/${name}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

// The logo for the light page of GitHub and the logo for its dark page: one drawing in two pairs of colours.
const LIGHT = { name: 'logo-light.svg', ink: '#1F2328', rotor: '#24478F' };
const DARK = { name: 'logo-dark.svg', ink: '#E6EDF3', rotor: '#8FB0F0' };
const count = (text: string, part: string): number => text.split(part).length - 1;
// A colour given by name, or a style attribute, anywhere in the file.
const NAMED = /style=|currentColor|\b(black|white|red|blue|green|gray|grey|navy|silver|yellow|orange|purple|transparent)\b/i;

test('logo files: each logo is one SVG of 64 by 64 with a title, in the two colours of its page, and it loads nothing', () => {
  for (const [logo, other] of [[LIGHT, DARK], [DARK, LIGHT]]) {
    const text = file(logo.name);
    assert.ok(text.startsWith('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" '), logo.name);
    assert.ok(text.endsWith('</svg>\n'), logo.name);
    assert.equal(count(text, '<svg'), 1, logo.name);
    assert.equal(count(text, '<title id="title">Selfwind</title>'), 1, logo.name);
    // Two circles, the ring and the hub, drawn as a line in the ink with nothing filled in. One filled part, the rotor. No other colour.
    assert.equal(count(text, '<circle '), 2, logo.name);
    assert.equal(count(text, `fill="none" stroke="${logo.ink}"`), 2, logo.name);
    assert.equal(count(text, `<path class="rotor" fill="${logo.rotor}"`), 1, logo.name);
    assert.equal(count(text, 'fill="'), 3, logo.name);
    assert.equal(count(text, 'stroke="'), 2, logo.name);
    assert.equal(count(text, '#'), 3, logo.name);
    assert.equal(/fill|stroke|color/.test(text.slice(text.indexOf('<style>'), text.indexOf('</style>'))), false, logo.name);
    assert.equal(text.includes(other.ink) || text.includes(other.rotor), false, logo.name);
    assert.equal(/<script|href|url\(|@import/.test(text), false, logo.name);
    assert.equal(count(text, 'http'), 1, logo.name);
    // No colour by name and no style attribute outside the style of the file.
    assert.equal(NAMED.test(text.slice(0, text.indexOf('<style>')) + text.slice(text.indexOf('</style>'))), false, logo.name);
  }
});

test('logo same: the dark logo is the light logo with its two colours changed and nothing else', () => {
  assert.equal(file(DARK.name), file(LIGHT.name).replaceAll(LIGHT.ink, DARK.ink).replaceAll(LIGHT.rotor, DARK.rotor));
});

// The loop of the rotor: at rest, seven swings to one side and the other, each smaller than the one before, and at rest again from 48% to the end.
const SWING = ['0% 0', '5% -62', '13% 46', '20% -32', '27% 21', '33% -12', '38% 6', '43% -2', '48%, 100% 0'];

test('logo moves: the rotor swings in ever smaller swings, rests where it started, and stands still for a reader who asked for less motion', () => {
  const frames = SWING.map((step) => `      ${step.slice(0, step.lastIndexOf(' '))} { transform: rotate(${step.slice(step.lastIndexOf(' ') + 1)}deg); }\n`).join('');
  for (const logo of [LIGHT, DARK]) {
    const text = file(logo.name);
    assert.equal(count(text, 'class="rotor"'), 1, logo.name);
    assert.equal(count(text, '    .rotor { transform-origin: 32px 32px; animation: settle 9s ease-in-out infinite; }\n'), 1, logo.name);
    assert.equal(count(text, `    @keyframes settle {\n${frames}    }\n`), 1, logo.name);
    assert.equal(count(text, 'rotate('), 9, logo.name);
    assert.equal(count(text, '    @media (prefers-reduced-motion: reduce) { .rotor { animation: none; } }\n'), 1, logo.name);
  }
});
```

What the files are, rule by rule. The test that holds a rule stands behind it in brackets; all of them are in `test/logo.test.ts`.

- Each logo is one SVG of 64 by 64 with the title `Selfwind`. It holds two circles, the ring and the hub, each drawn as a line in the ink of its page with nothing filled in, and one filled part, the rotor, in the colour of the rotor. No element outside the style names a colour by name or by a `style` attribute, the style inside the file names no colour, and it holds no colour of the other page, no script and no link. The one address in it is the name of the SVG format. It ends with one line break. (`logo files`)
- The dark logo is the light logo with its two colours changed, and nothing else. (`logo same`)
- The rotor is the one part with the class `rotor`. Its loop takes nine seconds and goes on without end: it starts at rest, at 0 degrees, swings seven times to one side and the other, each swing smaller than the one before, from 62 degrees down to 2, and from 48% of the loop to its end it is at rest again. The file holds no other turn. For a reader who asked for less motion it has no animation. (`logo moves`)

The pins change these lines. Each block shows the line as this plan writes it. Each pin was tried as it is written here and makes its test fail: hand it in as it stands.

- `logo-files`, in `docs/img/logo-dark.svg`: Draw the ring of the dark logo in the ink of the light page. The pin that was tried: find `r="27" fill="none" stroke="#E6EDF3"`, replace `r="27" fill="none" stroke="#1F2328"`.

```svg
<circle cx="32" cy="32" r="27" fill="none" stroke="#E6EDF3" stroke-width="3.5"/>
```

- `logo-same`, in `docs/img/logo-dark.svg`: Let the dark rotor swing further than the light one. The pin that was tried: find `5% { transform: rotate(-62deg); }`, replace `5% { transform: rotate(-90deg); }`.

```svg
5% { transform: rotate(-62deg); }
```

- `logo-moves`, in `docs/img/logo-light.svg`: Let the rotor swing for a reader who asked for less motion. The pin that was tried: find `.rotor { animation: none; }`, replace `.rotor { animation-duration: 9s; }`.

```svg
@media (prefers-reduced-motion: reduce) { .rotor { animation: none; } }
```

### t2

The drawing of the board: four states as rounded boxes and four moves as arrows, each with its words next to it. Three new files.

**`docs/img/board-light.svg`** is new and is exactly the text below. Copy it; change no line.

```svg
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 208" width="620" role="img" aria-labelledby="title desc">
  <title id="title">The board</title>
  <desc id="desc">Four states. Ready work is picked up at once and becomes Building. Building becomes Shipped when it is merged and released. A question only you can answer moves the work to Needs answer, and your answer moves it back to Ready.</desc>
  <defs>
    <marker id="tip" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto">
      <path d="M0 0 L8 4 L0 8 Z" fill="#59636E"/>
    </marker>
  </defs>
  <g fill="none" stroke="#59636E" stroke-width="1.5">
    <path d="M124 38 H246" marker-end="url(#tip)"/>
    <path d="M352 38 H474" marker-end="url(#tip)"/>
    <path d="M300 60 V138" marker-end="url(#tip)"/>
    <path d="M236 162 H96 Q72 162 72 138 V62" marker-end="url(#tip)"/>
  </g>
  <g fill="none" stroke-width="1.5">
    <rect x="20" y="16" width="104" height="44" rx="22" stroke="#1F2328"/>
    <rect x="248" y="16" width="104" height="44" rx="22" stroke="#1F2328"/>
    <rect x="476" y="16" width="104" height="44" rx="22" stroke="#24478F" stroke-width="2"/>
    <rect x="236" y="140" width="128" height="44" rx="22" stroke="#8A6714" stroke-width="2"/>
  </g>
  <g font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', 'Noto Sans', Helvetica, Arial, sans-serif">
    <g font-size="14" font-weight="600" text-anchor="middle" fill="#1F2328">
      <text x="72" y="43">Ready</text>
      <text x="300" y="43">Building</text>
      <text x="528" y="43">Shipped</text>
      <text x="300" y="167">Needs answer</text>
    </g>
    <g font-size="11" fill="#59636E">
      <text x="186" y="30" text-anchor="middle">picked up at once</text>
      <text x="414" y="30" text-anchor="middle">merged and released</text>
      <text x="310" y="104">a question only you can answer</text>
      <text x="154" y="154" text-anchor="middle">your answer</text>
    </g>
  </g>
</svg>
```

**`docs/img/board-dark.svg`** is new and is exactly the text below. It is the light file with four colours changed: `#1F2328` is `#E6EDF3` here, `#59636E` is `#9198A1`, `#24478F` is `#8FB0F0` and `#8A6714` is `#D9B55C`. Copy it; change no line.

```svg
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 208" width="620" role="img" aria-labelledby="title desc">
  <title id="title">The board</title>
  <desc id="desc">Four states. Ready work is picked up at once and becomes Building. Building becomes Shipped when it is merged and released. A question only you can answer moves the work to Needs answer, and your answer moves it back to Ready.</desc>
  <defs>
    <marker id="tip" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto">
      <path d="M0 0 L8 4 L0 8 Z" fill="#9198A1"/>
    </marker>
  </defs>
  <g fill="none" stroke="#9198A1" stroke-width="1.5">
    <path d="M124 38 H246" marker-end="url(#tip)"/>
    <path d="M352 38 H474" marker-end="url(#tip)"/>
    <path d="M300 60 V138" marker-end="url(#tip)"/>
    <path d="M236 162 H96 Q72 162 72 138 V62" marker-end="url(#tip)"/>
  </g>
  <g fill="none" stroke-width="1.5">
    <rect x="20" y="16" width="104" height="44" rx="22" stroke="#E6EDF3"/>
    <rect x="248" y="16" width="104" height="44" rx="22" stroke="#E6EDF3"/>
    <rect x="476" y="16" width="104" height="44" rx="22" stroke="#8FB0F0" stroke-width="2"/>
    <rect x="236" y="140" width="128" height="44" rx="22" stroke="#D9B55C" stroke-width="2"/>
  </g>
  <g font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', 'Noto Sans', Helvetica, Arial, sans-serif">
    <g font-size="14" font-weight="600" text-anchor="middle" fill="#E6EDF3">
      <text x="72" y="43">Ready</text>
      <text x="300" y="43">Building</text>
      <text x="528" y="43">Shipped</text>
      <text x="300" y="167">Needs answer</text>
    </g>
    <g font-size="11" fill="#9198A1">
      <text x="186" y="30" text-anchor="middle">picked up at once</text>
      <text x="414" y="30" text-anchor="middle">merged and released</text>
      <text x="310" y="104">a question only you can answer</text>
      <text x="154" y="154" text-anchor="middle">your answer</text>
    </g>
  </g>
</svg>
```

**`test/board-drawing.test.ts`** is new and is exactly the code below. Copy it; change no line.

```ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const file = (name: string): string => readFileSync(new URL(`../docs/img/${name}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

// The drawing of the board for the light page of GitHub and the one for its dark page: one drawing in two sets of four colours.
const LIGHT = ['#1F2328', '#59636E', '#24478F', '#8A6714'];
const DARK = ['#E6EDF3', '#9198A1', '#8FB0F0', '#D9B55C'];
const STATES = ['Ready', 'Building', 'Shipped', 'Needs answer'];
const MOVES = ['picked up at once', 'merged and released', 'a question only you can answer', 'your answer'];
const count = (text: string, part: string): number => text.split(part).length - 1;
// A colour given by name, a style attribute or a style element, anywhere in the file.
const NAMED = /style=|<style|currentColor|\b(black|white|red|blue|green|gray|grey|navy|silver|yellow|orange|purple|transparent)\b/i;

test('board drawing: each drawing is one SVG that names the four states and the four moves once each, and it loads nothing', () => {
  for (const name of ['board-light.svg', 'board-dark.svg']) {
    const text = file(name);
    assert.ok(text.startsWith('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 208" '), name);
    assert.ok(text.endsWith('</svg>\n'), name);
    assert.equal(count(text, '<svg'), 1, name);
    assert.equal(count(text, '<title id="title">The board</title>'), 1, name);
    assert.equal(count(text, '<desc id="desc">Four states. '), 1, name);
    assert.equal(count(text, '<text '), 8, name);
    for (const label of [...STATES, ...MOVES]) assert.equal(count(text, `>${label}</text>`), 1, `${name}: ${label}`);
    assert.equal(count(text, '<rect '), 4, name);
    assert.equal(count(text, ' rx="22" '), 4, name);
    assert.equal(count(text, ' marker-end="url(#tip)"/>'), 4, name);
    assert.equal(count(text, '<marker id="tip" '), 1, name);
    // Every colour is one of the four of the page: five elements name what fills them, two of them nothing, and five name their line.
    assert.equal(count(text, 'fill="'), 5, name);
    assert.equal(count(text, 'fill="none"'), 2, name);
    assert.equal(count(text, 'stroke="'), 5, name);
    assert.equal(count(text, '#'), 12, name);
    assert.equal(/<script|<style|href|@import/.test(text), false, name);
    assert.equal(NAMED.test(text), false, name);
    assert.equal(count(text, 'url('), 4, name);
    assert.equal(count(text, 'http'), 1, name);
  }
});

test('board inks: the dark drawing is the light drawing with its four colours changed and nothing else', () => {
  const light = file('board-light.svg');
  // The ink and the soft ink stand three times each, the colour of Shipped and the colour of the question once.
  assert.deepEqual(LIGHT.map((colour) => count(light, colour)), [3, 3, 1, 1]);
  for (const colour of DARK) assert.equal(light.includes(colour), false, colour);
  assert.equal(file('board-dark.svg'), LIGHT.reduce((text, colour, i) => text.replaceAll(colour, DARK[i]), light));
});
```

What the files are, rule by rule. The test that holds a rule stands behind it in brackets; both are in `test/board-drawing.test.ts`.

- Each drawing is one SVG of 600 by 208 with the title `The board` and a description that starts with `Four states. `. It holds eight texts: the four states `Ready`, `Building`, `Shipped` and `Needs answer`, and the four moves `picked up at once`, `merged and released`, `a question only you can answer` and `your answer`, each once. It holds four boxes, each with round ends, and four arrows that end in the one arrow tip the file defines. Five elements name what fills them, two of them nothing, and five name the colour of their line. With the four arrows that name the tip, the file holds twelve `#` signs, so no element has a colour outside the four of its page. No colour is given by name, by a `style` attribute or by a `<style>` element. It holds no script, no style and no link, and the one address in it is the name of the SVG format. It ends with one line break. (`board drawing`)
- The light drawing holds its ink three times, its soft ink three times, the colour of Shipped once and the colour of the question once, and none of the dark colours. The dark drawing is the light drawing with its four colours changed, and nothing else. (`board inks`)

The pins change these lines. Each block shows the line as this plan writes it. Each pin was tried as it is written here and makes its test fail: hand it in as it stands.

- `board-drawing`, in `docs/img/board-light.svg`: Call the state Shipped by another name. The pin that was tried: find `>Shipped</text>`, replace `>Done</text>`.

```svg
<text x="528" y="43">Shipped</text>
```

- `board-inks`, in `docs/img/board-dark.svg`: Draw the box of the question in the colour of the light page. The pin that was tried: find `stroke="#D9B55C"`, replace `stroke="#8A6714"`.

```svg
<rect x="236" y="140" width="128" height="44" rx="22" stroke="#D9B55C" stroke-width="2"/>
```

### t3

The README opens with the logo and the name, and shows the drawing of the board under its first paragraph. One file changes and one is new.

**`README.md`**: two changes. No other line of the file changes.

1. The first line of the file, `# Selfwind`, becomes the nine lines of the block below. The empty line that stands after it stays.

```html
<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/img/logo-dark.svg">
    <source media="(prefers-color-scheme: light)" srcset="docs/img/logo-light.svg">
    <img alt="The Selfwind logo: the rotor that winds a self-winding watch." src="docs/img/logo-light.svg" width="112">
  </picture>
</p>

<h1 align="center">Selfwind</h1>
```

2. Directly after the line that starts with `An open-source software factory you attach to an existing repo. ` come an empty line and the seven lines of the block below. The empty line that stood after that paragraph stays, so the block has one empty line above it and one below it, and the line `It is measured on three things: usage, time and autonomy.` follows.

```html
<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/img/board-dark.svg">
    <source media="(prefers-color-scheme: light)" srcset="docs/img/board-light.svg">
    <img alt="The board has four states. Ready work is picked up at once and becomes Building. Building becomes Shipped when it is merged and released. A question only you can answer moves the work to Needs answer, and your answer moves it back to Ready." src="docs/img/board-light.svg" width="620">
  </picture>
</p>
```

**`test/readme-top.test.ts`** is new and is exactly the code below. Copy it; change no line.

```ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const text = readFileSync(new URL('../README.md', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const readme = text.split('\n');

// The first lines of the README: the logo for the dark and the light page of GitHub, then the name.
const LOGO = [
  '<p align="center">',
  '  <picture>',
  '    <source media="(prefers-color-scheme: dark)" srcset="docs/img/logo-dark.svg">',
  '    <source media="(prefers-color-scheme: light)" srcset="docs/img/logo-light.svg">',
  '    <img alt="The Selfwind logo: the rotor that winds a self-winding watch." src="docs/img/logo-light.svg" width="112">',
  '  </picture>',
  '</p>',
  '',
  '<h1 align="center">Selfwind</h1>',
  '',
];
// The drawing of the board, for the dark and the light page.
const BOARD = [
  '<p align="center">',
  '  <picture>',
  '    <source media="(prefers-color-scheme: dark)" srcset="docs/img/board-dark.svg">',
  '    <source media="(prefers-color-scheme: light)" srcset="docs/img/board-light.svg">',
  '    <img alt="The board has four states. Ready work is picked up at once and becomes Building. Building becomes Shipped when it is merged and released. A question only you can answer moves the work to Needs answer, and your answer moves it back to Ready." src="docs/img/board-light.svg" width="620">',
  '  </picture>',
  '</p>',
];
const FIRST = 'An open-source software factory you attach to an existing repo. ';
const MEASURES = 'It is measured on three things: usage, time and autonomy.';

test('top logo: the README opens with the logo for the dark and the light page, then its name, then what Selfwind is', () => {
  assert.deepEqual(readme.slice(0, LOGO.length), LOGO);
  assert.ok(readme[LOGO.length].startsWith(FIRST));
  assert.equal(readme.filter((line) => line.startsWith('# ') || line.includes('<h1')).length, 1);
});

test('top board: the drawing of the board stands between the first paragraph and the three measures', () => {
  const first = readme.findIndex((line) => line.startsWith(FIRST));
  assert.ok(first >= 0);
  assert.deepEqual(readme.slice(first + 1, first + 3 + BOARD.length), ['', ...BOARD, '']);
  assert.equal(readme[first + 3 + BOARD.length], MEASURES);
  assert.equal(readme.filter((line) => line.includes('docs/img/board-')).length, 3);
});

test('top rest: the README has the 57 lines it had and the 16 that the two blocks add', () => {
  assert.equal(text.replace(/\n$/, '').split('\n').length, 73);
});
```

What the README is, rule by rule. The test that holds a rule stands behind it in brackets; all three are in `test/readme-top.test.ts`.

- The README starts with a centred picture of the logo: the dark file for the dark page, the light file for the light page and as the picture itself, 112 wide, with a text for a reader who cannot see it. Then an empty line, the name as a centred heading, an empty line, and the paragraph that says what Selfwind is. The name is the one heading of the first level in the file. (`top logo`)
- The drawing of the board stands directly under that paragraph, as a centred picture of 620 wide with the dark and the light file and a text that says what the drawing shows, with one empty line above it and one below it. The line about the three measures follows. Three lines of the file name a file of the drawing. (`top board`)
- The README has 73 lines: the 57 it had, and the 16 the two blocks add. A line added or removed anywhere else fails the count. (`top rest`) A changed word in an old line is not seen by a test, since no test holds the old text; the reviewer checks it in the diff.

The pins change these lines of `README.md`. Each block shows the line as this plan writes it. Each pin was tried as it is written here and makes its test fail: hand it in as it stands.

- `readme-top-logo`: Show the light logo on the dark page. The pin that was tried: find `srcset="docs/img/logo-dark.svg"`, replace `srcset="docs/img/logo-light.svg"`.

```html
<source media="(prefers-color-scheme: dark)" srcset="docs/img/logo-dark.svg">
```

- `readme-top-board`: Show the light drawing on the dark page. The pin that was tried: find `srcset="docs/img/board-dark.svg"`, replace `srcset="docs/img/board-light.svg"`.

```html
<source media="(prefers-color-scheme: dark)" srcset="docs/img/board-dark.svg">
```

## Checkpoints

```json
[
  {"id":"c1","title":"The README opens with a logo and a drawing of the board","delivers":"`README.md` opens with the logo and the name and shows the drawing of the board under its first paragraph, each with a file for the light and one for the dark page of GitHub under `docs/img/`.","use":["node","--test","test/logo.test.ts","test/board-drawing.test.ts","test/readme-top.test.ts"],"status":"done","commit":"9ff3c978c315c3943458f7f3d3ee73a768aae6ec","evidence":"2026-12-01T14:56:24.946Z: 7 of 7 criteria proved. Tokens 386501, wall clock 121 s, human touches 0. Levels: t1 haiku/low, t2 haiku/low, t3 haiku/low, reviewer haiku/high."}
]
```

## How it runs

1. One checkpoint. The three tasks run side by side: no task reads what another one writes.
2. The driver does the rest in its fixed order: build each task in a scratch worktree, promote the files the task owns, prove the criteria, have a fresh reviewer with no write tools read the diff, run the `use` command, commit.
3. The driver runs the `use` command in the root of the plan's work tree. It is `node --test` on the three test files of the checkpoint, the real test runner of the repo, and no check of its own. The three files read `README.md` and the four SVG files from disk. The command passes when the README opens with the logo and shows the drawing, the README names exactly the four files `docs/img/board-dark.svg`, `docs/img/board-light.svg`, `docs/img/logo-dark.svg` and `docs/img/logo-light.svg`, and each of them is there, starts with the opening of an SVG and ends with its closing. It takes less than a second. On the code of before this plan it exits 1, because the three test files and the four SVG files do not exist yet.
4. Whether the pictures look right on GitHub, and whether the rotor swings there, is seen on the page of the repo after the ship. When the swing does not show, the logo stands still at rest, which is the logo.
5. The daemon carries the plan and ships it, or `node bin/selfwind.ts queue` when no daemon runs.

## The proof

```json
[
  {"id":"logo-files","task":"t1","claim":"Each logo is one SVG in the two colours of its page that loads nothing.","test":["node","--test","--test-name-pattern","logo files","test/logo.test.ts"],"mutation":{"file":"docs/img/logo-dark.svg","intent":"Draw the ring of the dark logo in the ink of the light page.","find":"r=\"27\" fill=\"none\" stroke=\"#E6EDF3\"","replace":"r=\"27\" fill=\"none\" stroke=\"#1F2328\""},"status":"passed","evidence":"2026-12-01T14:54:52.699Z test 123 ms, changed run exit 1"},
  {"id":"logo-same","task":"t1","claim":"The dark logo is the light logo with its two colours changed.","test":["node","--test","--test-name-pattern","logo same","test/logo.test.ts"],"mutation":{"file":"docs/img/logo-dark.svg","intent":"Let the dark rotor swing further than the light one.","find":"5% { transform: rotate(-62deg); }","replace":"5% { transform: rotate(-90deg); }"},"status":"passed","evidence":"2026-12-01T14:54:52.917Z test 107 ms, changed run exit 1"},
  {"id":"logo-moves","task":"t1","claim":"The rotor swings, rests where it started, and stands still for a reader who asked for less motion.","test":["node","--test","--test-name-pattern","logo moves","test/logo.test.ts"],"mutation":{"file":"docs/img/logo-light.svg","intent":"Let the rotor swing for a reader who asked for less motion.","find":".rotor { animation: none; }","replace":".rotor { animation-duration: 9s; }"},"status":"passed","evidence":"2026-12-01T14:54:53.152Z test 105 ms, changed run exit 1"},
  {"id":"board-drawing","task":"t2","claim":"Each drawing of the board names the four states and the four moves once.","test":["node","--test","--test-name-pattern","board drawing","test/board-drawing.test.ts"],"mutation":{"file":"docs/img/board-light.svg","intent":"Call the state Shipped by another name.","find":">Shipped</text>","replace":">Done</text>"},"status":"passed","evidence":"2026-12-01T14:54:53.372Z test 110 ms, changed run exit 1"},
  {"id":"board-inks","task":"t2","claim":"The dark drawing is the light drawing with its four colours changed.","test":["node","--test","--test-name-pattern","board inks","test/board-drawing.test.ts"],"mutation":{"file":"docs/img/board-dark.svg","intent":"Draw the box of the question in the colour of the light page.","find":"stroke=\"#D9B55C\"","replace":"stroke=\"#8A6714\""},"status":"passed","evidence":"2026-12-01T14:54:53.596Z test 105 ms, changed run exit 1"},
  {"id":"readme-top-logo","task":"t3","claim":"The README opens with the logo for the dark and the light page, then its name.","test":["node","--test","--test-name-pattern","top logo","test/readme-top.test.ts"],"mutation":{"file":"README.md","intent":"Show the light logo on the dark page.","find":"srcset=\"docs/img/logo-dark.svg\"","replace":"srcset=\"docs/img/logo-light.svg\""},"status":"passed","evidence":"2026-12-01T14:54:53.811Z test 108 ms, changed run exit 1"},
  {"id":"readme-top-board","task":"t3","claim":"The drawing of the board stands between the first paragraph and the three measures.","test":["node","--test","--test-name-pattern","top board","test/readme-top.test.ts"],"mutation":{"file":"README.md","intent":"Show the light drawing on the dark page.","find":"srcset=\"docs/img/board-dark.svg\"","replace":"srcset=\"docs/img/board-light.svg\""},"status":"passed","evidence":"2026-12-01T14:54:54.034Z test 109 ms, changed run exit 1"}
]
```

## Review and hand over

The reviewer gets the checkpoint's records and the diff, and answers: does each test really test its claim, does each pin match its intent and change behaviour, did anything change outside the owned files, is anything secret-shaped in the diff, does every line under "Pinned lines" still stand exactly once in its file, are the four SVG files and the three test files the text of this plan line for line, did `README.md` change in the two places its task names and nowhere else (the README has 73 lines, and no old line has a changed word), and does any file load a script, a font or a file from another place, or name a colour by name or in a style attribute.

Hand over: the plan file and git are the whole state. What to look at after this plan: the page of the repo on GitHub, on its light and on its dark page. The logo stands above the name, the drawing of the board under the first paragraph, and the rotor swings and comes to rest.

Left out on purpose, with the reason:

- The name as a drawn word in the logo. A picture in a README cannot load a font, so the name is a heading of the README in the font of GitHub.
- A drawing of the board that moves. The owner wants an animation of the board; whether that is this drawing or the real board once it is built was asked and not answered.
- The short README with the rest in `docs/`, the three other drawings and the recording of a terminal. Plans of their own.
- A picture for a link that is shared, and an icon for a browser tab. Nobody asked for them.

Next plans, in order. Each is planned when its turn comes:

1. A short README with the rest in `docs/`: the lines about the commands move to `docs/commands.md`, and the answer about a repo that is skipped goes into `docs/faq.md`.
2. `docs/how-it-works.md` with three drawings in Mermaid: the way of one plan, who does what, how a claim is proved.
3. A recording of the terminal under "Try it", made by a script of our own from what `selfwind demo --adapter fake` prints.
