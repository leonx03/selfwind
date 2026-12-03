import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  MAX_IMAGE_BYTES, copyImages, listImages, readImages, saveImages, withImages, boardAttachment,
} from '../src/attachments.ts';
import { writeRepos, reposFile } from '../src/repos.ts';

function fresh(prefix: string): string {
  return mkdtempSync(join(tmpdir(), prefix));
}

const PNG_SIG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const pngBytes = (n = 4): Buffer => Buffer.concat([Buffer.from(PNG_SIG), Buffer.alloc(n)]);
const jpegBytes = (): Buffer => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(8)]);
const webpBytes = (): Buffer => Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBP'), Buffer.alloc(4)]);
const item = (type: string, bytes: Buffer) => ({ type, data: bytes.toString('base64') });
const MAX_CHARS = 4 * Math.ceil(MAX_IMAGE_BYTES / 3);

test('board image files: the image checks, the names, the copy and the list', () => {
  const root = fresh('sw-att-files-');
  try {
    assert.deepEqual(readImages(undefined), []);

    const reason = (value: unknown): string => {
      try { readImages(value); } catch (e) { return (e as Error).message; }
      return 'no error';
    };
    const six = Array.from({ length: 6 }, () => item('image/png', pngBytes()));
    assert.equal(reason(six), 'images must be a list of at most 5 images');
    assert.equal(reason('x'), 'images must be a list of at most 5 images');
    assert.equal(reason([{ type: 'image/gif', data: pngBytes().toString('base64') }]), 'image 1 is not png, jpeg or webp');
    assert.equal(reason([{ type: 'image/png', data: 'ab!d' }]), 'image 1 is not base64');
    assert.equal(reason([{ type: 'image/png', data: 'abc' }]), 'image 1 is not base64');
    const big = Buffer.concat([Buffer.from(PNG_SIG), Buffer.alloc(MAX_IMAGE_BYTES)]);
    assert.equal(reason([item('image/png', big)]), 'image 1 is larger than 5 MB');
    assert.equal(reason([{ type: 'image/png', data: '' }]), 'image 1 does not match its type');
    assert.equal(reason([{ type: 'image/png', data: 'AAAA' }]), 'image 1 does not match its type');
    assert.equal(reason([{ ...item('image/png', pngBytes()), extra: 1 }]), 'image 1 must hold exactly type and data');
    assert.equal(reason([item('image/jpeg', pngBytes())]), 'image 1 does not match its type');
    assert.equal(reason([item('image/webp', Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(8)]))]), 'image 1 does not match its type');
    assert.equal(reason([item('image/webp', webpBytes())]), 'no error');
    assert.equal(reason([item('image/jpeg', jpegBytes())]), 'no error');
    assert.equal(reason(['!'.repeat(MAX_CHARS + 1)].map((d) => ({ type: 'image/png', data: d }))), 'image 1 is larger than 5 MB');

    for (const prefix of ['notes', 'reply-', '../goal']) {
      assert.throws(() => saveImages(root, 'g-goal', prefix, readImages([item('image/png', pngBytes())])), /invalid image prefix/);
      assert.throws(() => copyImages(root, 'g-goal', prefix, []), /invalid image prefix/);
    }
    assert.equal(existsSync(join(root, '.selfwind', 'attachments')), false);

    const names = saveImages(root, 'g-goal', 'goal', readImages([item('image/png', pngBytes()), item('image/jpeg', jpegBytes()), item('image/webp', webpBytes())]));
    assert.deepEqual(names.map((p) => p.slice(p.lastIndexOf('goal-'))), ['goal-1.png', 'goal-2.jpg', 'goal-3.webp']);
    assert.deepEqual(readFileSync(names[0] as string), pngBytes());
    assert.deepEqual(listImages(root, 'g-goal'), ['goal-1.png', 'goal-2.jpg', 'goal-3.webp']);

    // An old file is never written over: the undo removes only what this call wrote.
    const folder = join(root, '.selfwind', 'attachments', 'g-old');
    mkdirSync(folder, { recursive: true });
    writeFileSync(join(folder, 'goal-2.png'), 'old');
    assert.throws(() => saveImages(root, 'g-old', 'goal', [{ type: 'image/png', bytes: pngBytes() }, { type: 'image/png', bytes: pngBytes() }]));
    assert.equal(existsSync(join(folder, 'goal-1.png')), false);
    assert.equal(readFileSync(join(folder, 'goal-2.png'), 'utf8'), 'old');

    // A copy keeps the bytes and the extension of its source.
    const src = join(root, 'source.png');
    writeFileSync(src, pngBytes(9));
    const copied = copyImages(root, 'p-copy', 'goal', [src]);
    assert.deepEqual(readFileSync(copied[0] as string), pngBytes(9));
    assert.ok((copied[0] as string).endsWith('goal-1.png'));

    // The list keeps only the names of images.
    writeFileSync(join(root, '.selfwind', 'attachments', 'g-goal', 'notes.png'), 'x');
    writeFileSync(join(root, '.selfwind', 'attachments', 'g-goal', 'goal-9.png'), 'x');
    writeFileSync(join(root, '.selfwind', 'attachments', 'g-goal', 'goal-1.gif'), 'x');
    assert.deepEqual(listImages(root, 'g-goal'), ['goal-1.png', 'goal-2.jpg', 'goal-3.webp']);
    assert.deepEqual(listImages(root, 'g-none'), []);

    assert.equal(withImages('  hi  ', ['/a/goal-1.png']), 'hi\n\nImage: /a/goal-1.png');
    assert.equal(withImages(' ', ['/a/x.png', '/a/y.jpg']), 'Image: /a/x.png\nImage: /a/y.jpg');
    assert.equal(withImages(' hi ', []), 'hi');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('board image gitignore: a saved image is invisible to git in a repo without its own ignore file', () => {
  const repo = fresh('sw-att-git-');
  try {
    const git = (args: string[]) => spawnSync('git', args, { cwd: repo, encoding: 'utf8' });
    git(['init', '-q']);
    assert.equal(existsSync(join(repo, '.gitignore')), false);
    saveImages(repo, 'g-goal', 'goal', [{ type: 'image/png', bytes: pngBytes() }]);
    const status = git(['status', '--porcelain', '--untracked-files=all']).stdout;
    assert.equal(status.includes('.selfwind/attachments'), false, status);
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
});

test('board image serve: boardAttachment gives the bytes and type of a listed image and refuses null values, a bad id, a name outside the pattern, an unreadable repo list, an unlisted repo and a missing file', async () => {
  const home = fresh('sw-att-home-');
  const repo = fresh('sw-att-repo-');
  const other = fresh('sw-att-other-');
  try {
    writeRepos([{ path: repo, branch: 'main' }], home);
    saveImages(repo, 'g-goal', 'goal', [{ type: 'image/png', bytes: pngBytes(3) }]);
    const missing = 'the request names repo, id and name';

    for (const [r, i, n] of [[null, 'g-goal', 'goal-1.png'], [repo, null, 'goal-1.png'], [repo, 'g-goal', null]] as const) {
      const got = await boardAttachment(home, r, i, n);
      assert.equal(got.status, 400);
      assert.equal(got.body, missing);
    }
    assert.deepEqual(await boardAttachment(home, repo, 'Bad', 'goal-1.png'), { status: 400, type: 'text/plain; charset=utf-8', body: 'invalid plan id: Bad' });
    for (const n of ['../ledger.jsonl', 'goal-1.gif', 'x.png']) {
      const got = await boardAttachment(home, repo, 'g-goal', n);
      assert.equal(got.status, 400, n);
      assert.equal(got.body, 'not an image name', n);
    }

    const ok = await boardAttachment(home, repo, 'g-goal', 'goal-1.png');
    assert.equal(ok.status, 200);
    assert.equal(ok.type, 'image/png');
    assert.deepEqual(ok.body, pngBytes(3));

    const gone = await boardAttachment(home, repo, 'g-goal', 'goal-2.png');
    assert.deepEqual(gone, { status: 404, type: 'text/plain; charset=utf-8', body: 'no such image' });

    const unlisted = await boardAttachment(home, other, 'g-goal', 'goal-1.png');
    assert.deepEqual(unlisted, { status: 404, type: 'text/plain; charset=utf-8', body: `not on the repo list: ${other}` });

    writeFileSync(reposFile(home), '{');
    const broken = await boardAttachment(home, repo, 'g-goal', 'goal-1.png');
    assert.equal(broken.status, 404);
    assert.ok(String(broken.body).startsWith('cannot read the repo list: '), String(broken.body));
  } finally {
    rmSync(home, { recursive: true, force: true });
    rmSync(repo, { recursive: true, force: true });
    rmSync(other, { recursive: true, force: true });
  }
});
