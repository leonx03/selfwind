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
