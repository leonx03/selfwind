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
