import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { addReply, loadReplies, markRepliesUsed, readReplies, repliesFile, repliesNote, unusedReplies, writeReplies } from '../src/replies.ts';
import type { Reply } from '../src/replies.ts';
import { ledgerFile, read } from '../src/ledger.ts';

function fresh(): string {
  return mkdtempSync(join(tmpdir(), 'sw-replies-'));
}

test('ticket reply kept: a reply is kept trimmed with its time, newest last, as one human touch, and a blank one is refused', () => {
  const root = fresh();
  try {
    addReply(root, '0001-a', '  first  ', 1000);
    addReply(root, '0001-a', 'second', 2000);
    assert.deepEqual(readReplies(root, '0001-a'), [{ text: 'first', at: 1000 }, { text: 'second', at: 2000 }]);
    const touches = read(ledgerFile(root)).filter((e) => e.kind === 'touch') as Array<Record<string, unknown>>;
    assert.equal(touches.length, 2);
    assert.deepEqual(touches.map((t) => t.what), ['reply', 'reply']);
    assert.deepEqual(touches.map((t) => t.plan), ['0001-a', '0001-a']);

    const before = readFileSync(join(root, repliesFile('0001-a')), 'utf8');
    assert.throws(() => addReply(root, '0001-a', '   ', 3000), { message: 'a reply needs a text' });
    assert.equal(readFileSync(join(root, repliesFile('0001-a')), 'utf8'), before);
    assert.equal(read(ledgerFile(root)).filter((e) => e.kind === 'touch').length, 2);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('ticket reply used: only the first count of replies is marked, the input stays, and the note counts what is not read', () => {
  const list: Reply[] = [{ text: 'a', at: 1 }, { text: 'b', at: 2, used_at: 5 }, { text: 'c', at: 3 }];
  const out = markRepliesUsed(list, 2, 9);
  assert.deepEqual(out, [{ text: 'a', at: 1, used_at: 9 }, { text: 'b', at: 2, used_at: 5 }, { text: 'c', at: 3 }]);
  assert.deepEqual(list[0], { text: 'a', at: 1 });
  assert.deepEqual(unusedReplies(out).map((r) => r.text), ['c']);

  assert.equal(repliesNote([{ text: 'a', at: 1, used_at: 2 }, { text: 'b', at: 3 }]), '2 replies, 1 not read yet');
  assert.equal(repliesNote([{ text: 'a', at: 1, used_at: 2 }]), '1 reply');
  assert.equal(repliesNote([{ text: 'a', at: 1 }]), '1 reply, 1 not read yet');
  assert.equal(repliesNote([]), '');
});

test('ticket reply file: the file name, the rules of a replies file, reading and writing', () => {
  assert.equal(repliesFile('0001-a'), 'plans/0001-a.replies.json');
  assert.throws(() => repliesFile('Bad'), { message: 'invalid plan id: Bad' });
  assert.throws(() => repliesFile('../x'), { message: 'invalid plan id: ../x' });

  assert.deepEqual(loadReplies(null), { replies: [], errors: [] });
  const good = [{ text: 'a', at: 1 }, { text: 'b', at: 2, used_at: 3 }];
  assert.deepEqual(loadReplies(JSON.stringify(good)), { replies: good, errors: [] });

  const bad = [
    'nope',
    '{"text":"a","at":1}',
    '[{"text":" ","at":1}]',
    '[{"text":"a"}]',
    '[{"text":"a","at":-1}]',
    '[{"text":"a","at":"1"}]',
    '[{"text":"a","at":1,"used_at":-1}]',
    '[{"text":"a","at":1,"used_at":"2"}]',
    '[{"text":"a","at":1,"by":"x"}]',
  ];
  for (const text of bad) {
    const r = loadReplies(text);
    assert.deepEqual(r.replies, [], text);
    assert.ok(r.errors.length >= 1, text);
  }

  const root = fresh();
  try {
    assert.deepEqual(readReplies(root, '0001-a'), []);
    mkdirSync(join(root, 'plans'));
    writeFileSync(join(root, repliesFile('0001-a')), '[{"text":"a","at":1,"by":"x"}]');
    assert.throws(() => readReplies(root, '0001-a'), (e: Error) => e.message.startsWith('cannot read plans/0001-a.replies.json: '));
    rmSync(join(root, repliesFile('0001-a')));

    const list: Reply[] = [{ text: 'a', at: 1 }];
    const plansDir = join(root, 'plans');
    rmSync(plansDir, { recursive: true, force: true });
    writeReplies(root, '0001-a', list);
    assert.equal(readFileSync(join(root, repliesFile('0001-a')), 'utf8'), `${JSON.stringify(list, null, 2)}\n`);
    assert.deepEqual(readdirSync(plansDir), ['0001-a.replies.json']);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
