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
