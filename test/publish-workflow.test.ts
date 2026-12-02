import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const RAW = readFileSync(join(ROOT, '.github', 'workflows', 'publish.yml'), 'utf8').replace(/\r\n/g, '\n').split('\n');

// A line without its comment: the text from a space and # on is cut off.
function code(line: string): string {
  const cut = line.indexOf(' #');
  return cut < 0 ? line : line.slice(0, cut);
}
const ALL = RAW.map(code);
const indentOf = (line: string): number => line.length - line.trimStart().length;
// The commands of the steps of a job that are written as `run:`, in every job of the file.
const commandsOf = (lines: string[]): string[] => steps(lines).filter((s) => s[0] === '- run: |').flatMap((s) => s.slice(1));

// The lines under the line whose trimmed text is `key`, trimmed, down to the first line not deeper than it.
function under(lines: string[], key: string): string[] {
  const i = lines.findIndex((l) => l.trim() === key);
  if (i < 0) return [];
  const depth = indentOf(lines[i]);
  const out: string[] = [];
  for (const l of lines.slice(i + 1)) {
    if (l.trim() === '') continue;
    if (indentOf(l) <= depth) break;
    out.push(l.trim());
  }
  return out;
}

// The jobs: a name line is two spaces deep under `jobs:`; each job keeps its lines, comments cut off.
function jobsOf(): Map<string, string[]> {
  const map = new Map<string, string[]>();
  let name = '';
  for (const l of ALL.slice(ALL.indexOf('jobs:') + 1)) {
    if (l.trim() === '') continue;
    const m = /^  ([a-z]+):$/.exec(l);
    if (m) {
      name = m[1];
      map.set(name, []);
      continue;
    }
    map.get(name)?.push(l);
  }
  return map;
}
const JOBS = jobsOf();
const job = (name: string): string[] => JOBS.get(name) ?? [];

// The lines of a job that stand four spaces deep, trimmed, with their comments.
const direct = (lines: string[]): string[] => lines.filter((l) => indentOf(l) === 4).map((l) => l.trim());

// The steps of a job: each starts with its dash line, six spaces deep; the rest of its lines are trimmed.
function steps(lines: string[]): string[][] {
  const out: string[][] = [];
  let cur: string[] | null = null;
  for (const l of lines) {
    if (l.trim() === '') continue;
    const n = indentOf(l);
    if (n === 4) {
      cur = null;
      continue;
    }
    if (n === 6 && l.trim().startsWith('- ')) {
      cur = [l.trim()];
      out.push(cur);
      continue;
    }
    if (cur !== null) cur.push(l.trim());
  }
  return out;
}
const usesOf = (st: string[][]): string[] => st.filter((s) => s[0].startsWith('- uses: ')).map((s) => s[0].slice('- uses: '.length));
const runsOf = (st: string[][]): string[][] => st.filter((s) => s[0] === '- run: |').map((s) => s.slice(1));

const C = [
  'echo "VERSION=${REF#v}" >> "$GITHUB_ENV"',
  'node scripts/build.ts out/package "$VERSION"',
  'mkdir -p out/npm',
  'npm pack ./out/package --pack-destination out/npm',
  'npm install --global --prefix out/prefix "./out/npm/selfwind-$VERSION.tgz"',
  'test "$(out/prefix/bin/selfwind version)" = "$VERSION"',
  'python scripts/wheel.py out/wheel "$VERSION"',
  'python -m venv out/venv',
  'out/venv/bin/pip install "out/wheel/selfwind-$VERSION-py3-none-any.whl"',
  'test "$(out/venv/bin/selfwind version)" = "$VERSION"',
];

test('starts on: a pushed tag of three numbers and a start from the Actions page, and nothing else', () => {
  assert.equal(RAW[0], 'name: publish');
  assert.deepEqual(ALL.filter((l) => /^[a-z]+:/.test(l)).map((l) => l.split(':')[0]), ['name', 'on', 'permissions', 'env', 'jobs']);
  for (const l of RAW) {
    assert.ok(!l.includes('\t'), `a tab in: ${l}`);
    assert.equal(indentOf(l) % 2, 0, `an odd indent in: ${l}`);
  }
  const on = under(ALL, 'on:');
  assert.deepEqual(on.slice(0, -1), ['push:', 'tags:', "- 'v[0-9]+.[0-9]+.[0-9]+'", 'workflow_dispatch:', 'inputs:', 'version:', 'required: true', 'type: string']);
  assert.match(on[on.length - 1], /^description: '[^']*Nothing is published[^']*'$/);
  assert.deepEqual(ALL.map((l) => l.trim()).filter((l) => /^(branches|paths|pull_request|schedule|release:)/.test(l)), []);
});

test('dry run: a start from the Actions page runs the build job and no publish job', () => {
  const ifs = ALL.map((l) => l.trim()).filter((l) => l.startsWith('if:'));
  assert.deepEqual(ifs, ["if: github.event_name == 'push'"]);
  assert.ok(direct(job('pypi')).includes("if: github.event_name == 'push'"));
  assert.ok(!direct(job('build')).some((l) => l.startsWith('if:') || l.startsWith('needs:')));
  assert.ok(!direct(job('npm')).some((l) => l.startsWith('if:')));
});

test('pypi first: the npm job waits for the PyPI job, the PyPI job for the build job, and nothing lets a job go on after a failure', () => {
  assert.deepEqual([...JOBS.keys()], ['build', 'pypi', 'npm']);
  for (const name of ['build', 'pypi', 'npm']) assert.ok(direct(job(name)).includes('runs-on: ubuntu-latest'), name);
  assert.ok(direct(job('pypi')).includes('needs: build'));
  assert.ok(direct(job('npm')).includes('needs: pypi'));
  assert.ok(!direct(job('build')).some((l) => l.startsWith('needs:')));
  assert.ok(!RAW.some((l) => l.includes('always()') || l.includes('continue-on-error')));
});

test('identity token: only the two publish jobs may ask GitHub for one, and every other permission is to read the repo', () => {
  assert.deepEqual(under(ALL, 'permissions:'), ['contents: read']);
  assert.ok(!direct(job('build')).includes('permissions:'));
  assert.deepEqual(under(job('pypi'), 'permissions:'), ['id-token: write']);
  assert.deepEqual(under(job('npm'), 'permissions:'), ['id-token: write']);
  assert.equal(ALL.filter((l) => l.trim() === 'id-token: write').length, 2);
});

test('stored key: the workflow names no secret, no password and no token of a registry', () => {
  const banned = ['secrets.', 'password', 'auth_token', 'authtoken', 'npm_token'];
  assert.deepEqual(RAW.filter((l) => banned.some((b) => l.toLowerCase().includes(b))), []);
});

test('release environment: both publish jobs run in the environment release, and the build job in none', () => {
  assert.ok(direct(job('pypi')).includes('environment: release'));
  assert.ok(direct(job('npm')).includes('environment: release'));
  assert.ok(!direct(job('build')).some((l) => l.startsWith('environment:')));
  assert.equal(ALL.map((l) => l.trim()).filter((l) => l.startsWith('environment:')).length, 2);
  // The comment names the site whose publisher settings name the environment.
  assert.ok(RAW.includes('    environment: release # the pending publisher on pypi.org names this environment'));
  assert.ok(RAW.includes('    environment: release # the trusted publisher on npmjs.com names this environment'));
});

test('tag version: the build job takes the version from the tag without its v, or from the input, and hands it to both scripts', () => {
  assert.deepEqual(under(ALL, 'env:'), ['REF: ${{ inputs.version || github.ref_name }}']);
  const runs = runsOf(steps(job('build')));
  assert.equal(runs.length, 3);
  assert.deepEqual(runs[0], [C[0]]);
  assert.equal(runs[1][0], C[1]);
  assert.equal(runs[2][0], C[6]);
  // Every `run` key is written `run: |`, so no command is read as YAML, and no command holds `${{`.
  const keys = ALL.map((l) => l.trim().replace(/^- /, '')).filter((l) => l.startsWith('run:'));
  assert.ok(keys.length > 0 && keys.every((k) => k === 'run: |'), `a run key not written run: |: ${keys.join(' / ')}`);
  const commands = [...commandsOf(job('build')), ...commandsOf(job('pypi')), ...commandsOf(job('npm'))];
  assert.ok(!commands.some((c) => c.includes('${{')));
});

test('checked install: the build job installs each package and stops when its selfwind version prints another version', () => {
  const st = steps(job('build'));
  const runs = runsOf(st);
  assert.deepEqual(runs.map((r) => r.length), [1, 5, 4]);
  assert.deepEqual(runs.flat(), C);
  const py = st.findIndex((s) => s[0] === '- uses: actions/setup-python@v6');
  const up = st.findIndex((s) => s[0] === '- uses: actions/upload-artifact@v5');
  const runIdx = st.flatMap((s, i) => (s[0] === '- run: |' ? [i] : []));
  assert.ok(runIdx.every((i) => i > py && i < up));
});

test('same files: the publish jobs take the files the build job made, and neither checks out the repo', () => {
  const st = steps(job('build'));
  assert.deepEqual(usesOf(st), ['actions/checkout@v5', 'actions/setup-node@v5', 'actions/setup-python@v6', 'actions/upload-artifact@v5', 'actions/upload-artifact@v5']);
  assert.deepEqual(st[0].slice(1), ['with:', 'persist-credentials: false']);
  assert.deepEqual(st[1].slice(1), ['with:', 'node-version: 24']);
  assert.deepEqual(st[2].slice(1), ['with:', "python-version: '3.x'"]);
  assert.deepEqual(st.filter((s) => s[0] === '- uses: actions/upload-artifact@v5'), [
    ['- uses: actions/upload-artifact@v5', 'with:', 'name: npm', 'path: out/npm/*.tgz', 'if-no-files-found: error'],
    ['- uses: actions/upload-artifact@v5', 'with:', 'name: wheel', 'path: out/wheel/*.whl', 'if-no-files-found: error'],
  ]);
  assert.deepEqual(steps(job('pypi')), [
    ['- uses: actions/download-artifact@v6', 'with:', 'name: wheel', 'path: dist'],
    ['- uses: pypa/gh-action-pypi-publish@release/v1'],
  ]);
  assert.deepEqual(steps(job('npm')), [
    ['- uses: actions/setup-node@v5', 'with:', 'node-version: 24'],
    ['- uses: actions/download-artifact@v6', 'with:', 'name: npm', 'path: tarball'],
    ['- run: |', 'npm publish ./tarball/*.tgz'],
  ]);
  for (const name of ['pypi', 'npm']) assert.ok(!job(name).some((l) => l.includes('actions/checkout') || l.includes('scripts/')), name);
});
