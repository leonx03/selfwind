import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const readme = readFileSync(new URL('../docs/commands.md', import.meta.url), 'utf8').replace(/\r\n/g, '\n').split('\n');

const SESSION = '- `selfwind session --role <lead|builder|reviewer> --prompt <text>` runs one session on the free seat whose login has the most room, and logs it to `.selfwind/ledger.jsonl`.';
const ROOM = 'A session goes to the free seat whose login has the most room. Each build session writes into its line of `.selfwind/ledger.jsonl` how full its login was, as the harness said it: the share that is used of the five-hour window and of the week. The fuller of the two counts, and a window whose reset has passed counts as empty. A seat with no such line in this repo counts as empty too. With the same room, the seat on which Selfwind used the fewest tokens in the last five hours goes first.';

test('readme session line: one session runs on the seat with the most room', () => {
  const hits = readme.filter((line) => line.startsWith('- `selfwind session '));
  assert.equal(hits.length, 1);
  assert.equal(hits[0], SESSION);
});

test('readme room: the section Seats says which seat a session goes to', () => {
  const at = readme.indexOf('## Seats');
  assert.ok(at >= 0);
  assert.ok(readme[at + 2].startsWith('A seat is a name, a harness and a config directory'));
  assert.deepEqual(readme.slice(at + 3, at + 6), ['', ROOM, '']);
  assert.ok(readme[at + 6].startsWith('To add a seat, run `selfwind seats add <name>`'));
  assert.equal(readme.filter((line) => line.includes('most room')).length, 2);
});
