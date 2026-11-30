import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defaults, GATES, loadConfig, readConfig } from '../src/config.ts';

const DEFAULT_LADDER = [['haiku', 'low'], ['haiku', 'high'], ['sonnet', 'medium'], ['sonnet', 'high'], ['opus', 'high']];

test('defaults: no config file gives the default ladder, deadlines and no gates', () => {
  const { config, errors } = loadConfig(null);
  assert.deepEqual(errors, []);
  assert.deepEqual(config, defaults());
  assert.deepEqual(config?.ladder, DEFAULT_LADDER);
  assert.deepEqual(config?.deadlines, { build: 1200000, test: 120000, review: 600000, use: 300000, suite: 600000 });
  assert.equal(config?.suite, null);
  assert.equal(config?.window_ms, 18000000);
  assert.deepEqual(config?.gates, []);
  assert.deepEqual(config?.protected, ['.git/', '.selfwind/', '.claude/', 'selfwind.config.json']);
  assert.equal(config?.release, null);
  assert.equal(config?.health, null);
  assert.equal(config?.rollback, null);
});

test('defaults: each call returns a new object that changes nothing else', () => {
  const a = defaults();
  a.ladder.push(['x', 'low']);
  a.deadlines.build = 1;
  a.gates.push('g');
  const b = defaults();
  assert.deepEqual(b.ladder, DEFAULT_LADDER);
  assert.equal(b.deadlines.build, 1200000);
  assert.deepEqual(b.gates, []);
});

test('defaults: a given key replaces its default and other deadlines keep theirs', () => {
  const { config, errors } = loadConfig('{"deadlines":{"build":5},"gates":["merge"]}');
  assert.deepEqual(errors, []);
  assert.equal(config?.deadlines.build, 5);
  assert.equal(config?.deadlines.test, 120000);
  assert.equal(config?.deadlines.review, 600000);
  assert.equal(config?.deadlines.use, 300000);
  assert.deepEqual(config?.gates, ['merge']);
  assert.deepEqual(config?.ladder, DEFAULT_LADDER);
});

test('unknown key is an error and the config is null', () => {
  const { config, errors } = loadConfig('{"bogus":1}');
  assert.equal(config, null);
  assert.deepEqual(errors, ['unknown key bogus']);
});

test('unknown key deadlines.<name> is an error', () => {
  const { config, errors } = loadConfig('{"deadlines":{"nope":1}}');
  assert.equal(config, null);
  assert.deepEqual(errors, ['unknown key deadlines.nope']);
});

test('ladder must be a non-empty list of [model, effort] pairs', () => {
  const bad = [
    '[]', '{}', '[["haiku"]]', '[["haiku","low","x"]]', '[["bad model!","low"]]',
    '[["haiku","extreme"]]', '[[1,"low"]]', '["haiku"]', '"haiku"',
  ];
  for (const ladder of bad) {
    const { config, errors } = loadConfig(`{"ladder":${ladder}}`);
    assert.equal(config, null, ladder);
    assert.equal(errors.length, 1, ladder);
    assert.match(errors[0], /^ladder /, ladder);
  }
  const ok = loadConfig('{"ladder":[["opus","max"],["claude-x.1_2[1m]","xhigh"]]}');
  assert.deepEqual(ok.errors, []);
  assert.deepEqual(ok.config?.ladder, [['opus', 'max'], ['claude-x.1_2[1m]', 'xhigh']]);
});

test('deadlines and window_ms must be whole numbers from 1 to 2147483647', () => {
  for (const v of ['0', '-1', '1.5', '2147483648', '"5"', 'null', 'true']) {
    const d = loadConfig(`{"deadlines":{"review":${v}}}`);
    assert.equal(d.config, null, v);
    assert.deepEqual(d.errors, [`deadlines.review must be a whole number from 1 to 2147483647`], v);
    const w = loadConfig(`{"window_ms":${v}}`);
    assert.equal(w.config, null, v);
    assert.deepEqual(w.errors, [`window_ms must be a whole number from 1 to 2147483647`], v);
  }
  const edge = loadConfig('{"window_ms":2147483647,"deadlines":{"use":1}}');
  assert.deepEqual(edge.errors, []);
  assert.equal(edge.config?.window_ms, 2147483647);
  assert.equal(edge.config?.deadlines.use, 1);
});

test('protected must be a list of non-empty strings', () => {
  for (const v of ['"x"', '[""]', '[1]', 'null', '{}']) {
    const { config, errors } = loadConfig(`{"protected":${v}}`);
    assert.equal(config, null, `protected ${v}`);
    assert.deepEqual(errors, ['protected must be a list of non-empty strings'], `protected ${v}`);
  }
  const ok = loadConfig('{"protected":["a","b"]}');
  assert.deepEqual(ok.errors, []);
  assert.deepEqual(ok.config?.protected, ['a', 'b']);
});

test('unknown gate is an error: gates is a list of merge and release only', () => {
  const ok = loadConfig('{"gates":["merge","release"]}');
  assert.deepEqual(ok.errors, []);
  assert.deepEqual(ok.config?.gates, ['merge', 'release']);
  assert.deepEqual(GATES, ['merge', 'release']);
  for (const v of ['["deploy"]', '["merge","deploy"]', '"merge"', '[""]', '[1]', 'null']) {
    const { config, errors } = loadConfig(`{"gates":${v}}`);
    assert.equal(config, null, v);
    assert.deepEqual(errors, ['gates must be a list of "merge" or "release"'], v);
  }
  assert.deepEqual(loadConfig('{"gates":["merge","merge"]}').config?.gates, ['merge', 'merge']);
});

test('suite: null with no file and with a file that does not give it, else a non-empty argv list', () => {
  assert.equal(loadConfig(null).config?.suite, null);
  assert.equal(loadConfig('{"window_ms":7}').config?.suite, null);
  const ok = loadConfig('{"suite":["npm","test"]}');
  assert.deepEqual(ok.errors, []);
  assert.deepEqual(ok.config?.suite, ['npm', 'test']);
  for (const v of ['[]', '"npm test"', '[""]']) {
    const { config, errors } = loadConfig(`{"suite":${v}}`);
    assert.equal(config, null, v);
    assert.deepEqual(errors, ['suite must be null or a non-empty list of non-empty strings'], v);
  }
});

test('suite deadline: deadlines.suite defaults to 600000 and must be a whole number from 1 to 2147483647', () => {
  assert.equal(loadConfig(null).config?.deadlines.suite, 600000);
  assert.equal(loadConfig('{"deadlines":{"suite":900000}}').config?.deadlines.suite, 900000);
  const zero = loadConfig('{"deadlines":{"suite":0}}');
  assert.equal(zero.config, null);
  assert.deepEqual(zero.errors, ['deadlines.suite must be a whole number from 1 to 2147483647']);
});

test('release, health and rollback are null or a non-empty argv list', () => {
  for (const key of ['release', 'health', 'rollback']) {
    for (const v of ['[]', '[""]', '"npm"', '[1]']) {
      const { config, errors } = loadConfig(`{"${key}":${v}}`);
      assert.equal(config, null, `${key} ${v}`);
      assert.deepEqual(errors, [`${key} must be null or a non-empty list of non-empty strings`], `${key} ${v}`);
    }
    const nul = loadConfig(`{"${key}":null}`);
    assert.deepEqual(nul.errors, []);
    assert.equal(nul.config?.[key as 'release'], null);
    const ok = loadConfig(`{"${key}":["npm","test"]}`);
    assert.deepEqual(ok.errors, []);
    assert.deepEqual(ok.config?.[key as 'release'], ['npm', 'test']);
  }
});

test('text that is not a JSON object is an error', () => {
  for (const text of ['{', 'not json', '[]', '3', 'null', '"x"']) {
    const { config, errors } = loadConfig(text);
    assert.equal(config, null, text);
    assert.equal(errors.length, 1, text);
  }
});

test('plan pair: the default is claude-fable-5-2 at xhigh', () => {
  const none = loadConfig(null);
  assert.deepEqual(none.errors, []);
  assert.deepEqual(none.config?.plan, ['claude-fable-5-2', 'xhigh']);
  const absent = loadConfig('{"window_ms":7}');
  assert.deepEqual(absent.errors, []);
  assert.deepEqual(absent.config?.plan, ['claude-fable-5-2', 'xhigh']);
});

test('plan pair: a pair in the file replaces the default', () => {
  const { config, errors } = loadConfig('{"plan":["m1","high"]}');
  assert.deepEqual(errors, []);
  assert.deepEqual(config?.plan, ['m1', 'high']);
  assert.deepEqual(config?.ladder, DEFAULT_LADDER);
});

test('plan pair: a wrong shape is refused', () => {
  for (const v of ['"m1"', '["m1"]', '["m1","high","x"]', '["m1","huge"]', '["m 1","high"]', '[1,"high"]']) {
    const { config, errors } = loadConfig(`{"plan":${v}}`);
    assert.equal(config, null, v);
    assert.deepEqual(errors, ['plan must be a [model, effort] pair'], v);
  }
});

test('plan pair: each default is a new pair', () => {
  const a = defaults();
  a.plan[0] = 'other';
  assert.deepEqual(defaults().plan, ['claude-fable-5-2', 'xhigh']);
});

test('readConfig reads selfwind.config.json from the root, or gives the defaults', () => {
  const dir = mkdtempSync(join(tmpdir(), 'sw-config-'));
  try {
    const none = readConfig(dir);
    assert.deepEqual(none, { config: defaults(), errors: [] });
    writeFileSync(join(dir, 'selfwind.config.json'), '{"window_ms":7}');
    const some = readConfig(dir);
    assert.deepEqual(some.errors, []);
    assert.equal(some.config?.window_ms, 7);
    writeFileSync(join(dir, 'selfwind.config.json'), '{"nope":1}');
    assert.equal(readConfig(dir).config, null);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
