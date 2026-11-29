import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { scan, scanDiff } from '../src/scan.ts';

// Canaries are built at run time so no line of this file holds a full secret.
const HIGH = ['Xq7Rt2Lm9', 'Ws4Zn8Bv6Cj1Hk5Pd3Fg0'].join('');

// The secret of each canary is its text, except the generic one, whose secret is the quoted value.
const CANARIES = [
  { shape: 'private-key', text: '-----BEGIN ' + 'RSA ' + 'PRIVATE KEY-----' },
  { shape: 'github-token', text: 'ghp_' + 'a1B2'.repeat(9) },
  { shape: 'anthropic-key', text: 'sk-ant-' + 'api03-' + 'a1B2'.repeat(5) },
  { shape: 'aws-access-key-id', text: 'AKIA' + 'ZX7Q2M4N6P8R0T1V' },
  { shape: 'slack-token', text: 'xoxb-' + '1234567890-' + 'a1B2c3D4e5F6' },
  { shape: 'stripe-live-key', text: 'sk_' + 'live_' + 'a1B2c3D4e5F6g7H8' },
  { shape: 'google-api-key', text: 'AIza' + 'a1B2c3D4e5F6g7H8' + 'i9J0k1L2m3N4o5P6q7R' },
  { shape: 'npm-token', text: 'npm_' + 'a1B2'.repeat(9) },
  {
    shape: 'jwt',
    text: 'eyJ' + 'hbGciOiJIUzI1NiJ9' + '.' + 'eyJ' + 'zdWIiOiIxMjM0In0' + '.' + 'dBjftJeZ4CVP',
  },
  { shape: 'generic', text: 'api' + 'Key = "' + HIGH + '"' },
];

function secretOf(c: { shape: string; text: string }): string {
  return c.shape === 'generic' ? HIGH : c.text;
}

function addedDiff(file: string, added: string[]): string {
  return ['--- a/' + file, '+++ b/' + file, '@@ -0,0 +1,' + added.length + ' @@', ...added.map((l) => '+' + l), ''].join('\n');
}

test('finds each shape on an added line with its file and new-file line', () => {
  const findings = scanDiff(addedDiff('src/app.ts', CANARIES.map((c) => c.text)));
  CANARIES.forEach((c, i) => {
    const hit = findings.filter((f) => f.shape === c.shape);
    assert.equal(hit.length, 1, c.shape);
    assert.equal(hit[0].file, 'src/app.ts');
    assert.equal(hit[0].line, i + 1);
  });
});

test('redacts the secret: a finding holds file, line, shape and a short hint only', () => {
  const findings = scanDiff(addedDiff('src/app.ts', CANARIES.map((c) => c.text)));
  const dump = JSON.stringify(findings);
  for (const c of CANARIES) assert.ok(!dump.includes(secretOf(c)), c.shape);
  const gh = findings.find((f) => f.shape === 'github-token');
  assert.equal(gh?.hint, 'ghp_…40');
  const generic = findings.find((f) => f.shape === 'generic');
  assert.equal(generic?.hint, HIGH.slice(0, 4) + '…' + HIGH.length);
});

test('scanDiff reads two files and two hunks with new-file line numbers', () => {
  const gh = 'ghp_' + 'a1B2'.repeat(9);
  const aws = 'AKIA' + 'ZX7Q2M4N6P8R0T1V';
  const anth = 'sk-ant-' + 'api03-' + 'a1B2'.repeat(5);
  const diff = [
    '--- a/a.ts',
    '+++ b/a.ts',
    '@@ -1,2 +1,3 @@',
    ' const x = 1;',
    '+const t = "' + gh + '";',
    ' const y = 2;',
    '@@ -10,1 +11,2 @@',
    '-old line',
    '\\ No newline at end of file',
    '+++ not a header',
    '+const k = "' + aws + '";',
    '--- a/b.ts',
    '+++ b/b.ts',
    '@@ -1 +1 @@',
    '+const s = "' + anth + '";',
    '',
  ].join('\n');
  const found = scanDiff(diff).map((f) => [f.file, f.line, f.shape]);
  assert.deepEqual(found, [
    ['a.ts', 2, 'github-token'],
    ['a.ts', 12, 'aws-access-key-id'],
    ['b.ts', 1, 'anthropic-key'],
  ]);
});

test('scanDiff reports nothing for a deleted file', () => {
  const diff = ['--- a/c.ts', '+++ /dev/null', '@@ -1 +0,0 @@', '-const t = "' + 'ghp_' + 'a1B2'.repeat(9) + '";', ''].join('\n');
  assert.deepEqual(scanDiff(diff), []);
});

test('scan reports 1-based lines and an empty file name by default', () => {
  const findings = scan('one\n' + 'ghp_' + 'a1B2'.repeat(9) + '\n');
  assert.equal(findings.length, 1);
  assert.equal(findings[0].line, 2);
  assert.equal(findings[0].file, '');
});

test('generic shape ignores low-entropy, short and ordinary values', () => {
  const text = [
    'const apiKey = "' + 'a'.repeat(30) + '";',
    'const token = "abc123xyz";',
    'const passwordHint = "use the vault for this";',
    'apiKey = "' + HIGH.slice(0, 19) + '"',
  ].join('\n');
  assert.deepEqual(scan(text), []);
});

test('private key shape covers the bare, RSA, EC, OPENSSH, ENCRYPTED and PGP BLOCK headers', () => {
  const kinds = ['PRIVATE KEY', 'RSA PRIVATE KEY', 'EC PRIVATE KEY', 'OPENSSH PRIVATE KEY', 'ENCRYPTED PRIVATE KEY', 'PGP PRIVATE KEY BLOCK'];
  for (const kind of kinds) {
    assert.deepEqual(scan('-----BEGIN ' + kind + '-----').map((f) => f.shape), ['private-key'], kind);
  }
  assert.deepEqual(scan('-----BEGIN ' + 'PUBLIC KEY-----'), []);
});

test('generic shape finds a quoted name in JSON, and YAML and env assignments', () => {
  const forms = [
    '{"apiKey": "' + HIGH + '"}',
    '{"client_secret": "' + HIGH + '"}',
    'api_key: "' + HIGH + '"',
    'API_KEY="' + HIGH + '"',
  ];
  forms.forEach((form, i) => {
    assert.deepEqual(scan(form).map((f) => f.shape), ['generic'], 'form ' + i);
  });
});

test('generic shape stays fast on one long word', () => {
  const line = 'apikey-'.repeat(20000) + ' x';
  const start = performance.now();
  assert.deepEqual(scan(line), []);
  const elapsed = performance.now() - start;
  assert.ok(elapsed < 2000, 'took ' + Math.round(elapsed) + ' ms');
});

test('two tokens of one shape on one line give two findings', () => {
  const first = 'ghp_' + 'a1B2'.repeat(9);
  const second = 'gho_' + 'Z9y8'.repeat(9);
  const found = scan('const t = ["' + first + '", "' + second + '"];');
  assert.deepEqual(
    found.map((f) => [f.line, f.shape, f.hint]),
    [
      [1, 'github-token', 'ghp_…40'],
      [1, 'github-token', 'gho_…40'],
    ],
  );
});

test('scanDiff drops the TAB git writes after a path with a space', () => {
  const diff = ['--- a/my notes.txt', '+++ b/my notes.txt\t', '@@ -0,0 +1 @@', '+const t = "' + 'ghp_' + 'a1B2'.repeat(9) + '";', ''].join('\n');
  assert.deepEqual(scanDiff(diff).map((f) => f.file), ['my notes.txt']);
});

test('scan finds nothing in the source of scan.ts or in this test file', () => {
  const src = readFileSync(fileURLToPath(new URL('../src/scan.ts', import.meta.url)), 'utf8');
  const self = readFileSync(fileURLToPath(new URL('./scan.test.ts', import.meta.url)), 'utf8');
  assert.deepEqual(scan(src, 'src/scan.ts'), []);
  assert.deepEqual(scan(self, 'test/scan.test.ts'), []);
});
