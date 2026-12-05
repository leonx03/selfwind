import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadPrinciples, principlesIndex } from '../src/principles.ts';
import { removeDir } from './fixtures/rm.ts';

const made: string[] = [];
after(() => {
  for (const dir of made) removeDir(dir);
});

// A temp folder of its own, removed after the tests.
function folder(): string {
  const dir = mkdtempSync(join(tmpdir(), 'selfwind-principles-'));
  made.push(dir);
  return dir;
}

test('principles load: loadPrinciples gives each md file of the folder with its name, when line, file and body, sorted by name, and skips other files', () => {
  const dir = folder();
  writeFileSync(join(dir, 'b-two.md'), '---\nname: b-two\nwhen: when two.\n---\n# Two\n\nbody b\n');
  writeFileSync(join(dir, 'a-one.md'), '---\nname: a-one\nwhen: when one.\n---\n# One\n\nbody a\n');
  writeFileSync(join(dir, 'notes.txt'), 'not a principle\n');
  assert.deepEqual(loadPrinciples(dir), [
    { name: 'a-one', when: 'when one.', file: join(dir, 'a-one.md'), body: '# One\n\nbody a' },
    { name: 'b-two', when: 'when two.', file: join(dir, 'b-two.md'), body: '# Two\n\nbody b' },
  ]);
});

test('principles refuse: a file without front matter, a name, a when line or a body, or whose name is not its file name, throws an error that names the file', () => {
  const cases: Array<[string, string]> = [
    ['nofront.md', '# T\n\nbody\n'],
    ['noname.md', '---\nwhen: w\n---\nbody\n'],
    ['nowhen.md', '---\nname: nowhen\n---\nbody\n'],
    ['nobody.md', '---\nname: nobody\nwhen: w\n---\n\n'],
    ['wrong.md', '---\nname: other\nwhen: w\n---\nbody\n'],
  ];
  for (const [file, text] of cases) {
    const dir = folder();
    writeFileSync(join(dir, file), text);
    assert.throws(
      () => loadPrinciples(dir),
      (e: Error) => e.message.startsWith('principle ') && e.message.includes(file),
      file,
    );
  }
});

test('principles crlf: a file with CRLF line breaks reads as one with LF line breaks, and its body is trimmed', () => {
  const lf = folder();
  const crlf = folder();
  writeFileSync(join(lf, 'c.md'), '---\nname: c\nwhen: w\n---\n# T\n\nbody\n');
  writeFileSync(join(crlf, 'c.md'), '---\r\nname: c\r\nwhen: w\r\n---\r\n\r\n# T\r\n\r\nbody\r\n\r\n');
  const a = loadPrinciples(lf)[0];
  const b = loadPrinciples(crlf)[0];
  assert.equal(b.name, a.name);
  assert.equal(b.when, a.when);
  assert.equal(b.body, a.body);
  assert.equal(b.body, b.body.trim());
  assert.equal(b.body, '# T\n\nbody');
});

test('principles index: the index is the heading, the read line with the folder, and one line per principle with its name and when line, joined with line breaks and none at the end, and no body', () => {
  const dir = folder();
  writeFileSync(join(dir, 'a-one.md'), '---\nname: a-one\nwhen: when one.\n---\n# One\n\nBODY LINE A\n');
  writeFileSync(join(dir, 'b-two.md'), '---\nname: b-two\nwhen: when two.\n---\n# Two\n\nBODY LINE B\n');
  const shown = dir.replace(/\\/g, '/');
  const want = [
    '## Principles',
    '',
    `Read \`${shown}/<name>.md\` only when its line fits what you do.`,
    '',
    '- a-one: when one.',
    '- b-two: when two.',
  ].join('\n');
  const got = principlesIndex(dir);
  assert.equal(got, want);
  assert.equal(got.endsWith('\n'), false);
  assert.equal(got.includes('BODY LINE'), false);
  assert.equal(got.includes('# One'), false);
});

test('principles set: the folder holds exactly the nine principles of the first set', () => {
  assert.deepEqual(loadPrinciples().map((p) => p.name), [
    'encode-lessons-in-structure',
    'fix-root-causes',
    'guard-the-context-window',
    'never-block-on-the-human',
    'never-weaken-a-test',
    'prove-it-works',
    'secrets-stay-with-the-human',
    'subtract-before-you-add',
    'test-behaviour-not-implementation',
  ]);
});

test('principles short: each when line is at most 80 characters and each body at most 25 lines', () => {
  for (const p of loadPrinciples()) {
    assert.ok(p.when.length <= 80, `${p.name}: ${p.when}`);
    assert.ok(p.body.split('\n').length <= 25, p.name);
  }
});
