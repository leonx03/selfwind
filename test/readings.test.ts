import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { age, clock, keepReading, lastReading, readingFile, readingText, validReading } from '../src/readings.ts';
import { removeDir } from './fixtures/rm.ts';

const FIVE_MS = 4102444800000;
const SEVEN_MS = 4102531200000;

// Runs a body with a fresh home directory and removes it afterwards.
async function inDir(fn: (dir: string) => Promise<void> | void): Promise<void> {
  const dir = mkdtempSync(join(tmpdir(), 'sw-readings-'));
  try {
    await fn(dir);
  } finally {
    removeDir(dir);
  }
}

const reading = (seat: string, at: number, used = 0.16) => ({ seat, at, five_hour: { used, resetsAt: FIVE_MS }, seven_day: { used: 0.18, resetsAt: SEVEN_MS } });

test('reading file: it sits under the home directory, named by its seat', () => {
  assert.equal(readingFile('work', join('h', 'x')), join('h', 'x', '.selfwind', 'readings', 'work.json'));
});

test('last reading: a kept reading is the last reading of its seat, and a later one takes its place', async () => {
  await inDir((home) => {
    assert.equal(lastReading('default', home), null);
    assert.equal(keepReading(reading('default', 1000), home), true);
    assert.deepEqual(lastReading('default', home), reading('default', 1000));
    assert.equal(keepReading(reading('default', 2000, 0.5), home), true);
    assert.deepEqual(lastReading('default', home), reading('default', 2000, 0.5));
    assert.equal(readFileSync(readingFile('default', home), 'utf8'), `${JSON.stringify(reading('default', 2000, 0.5))}\n`);
    assert.deepEqual(readdirSync(dirname(readingFile('default', home))), ['default.json']);
  });
});

test('reading per seat: a reading of one seat leaves the other seat alone', async () => {
  await inDir((home) => {
    keepReading(reading('default', 1000), home);
    keepReading(reading('work', 2000, 0.9), home);
    assert.deepEqual(lastReading('default', home), reading('default', 1000));
    assert.deepEqual(lastReading('work', home), reading('work', 2000, 0.9));
  });
});

test('refused reading: a reading that is not valid is not kept', async () => {
  await inDir((home) => {
    const good = reading('default', 1000);
    const bads: unknown[] = [
      null, 'x', [], { ...good, extra: 1 }, { seat: 'default', at: 1000, five_hour: null },
      { ...good, seat: '../x' }, { ...good, seat: 'Work' }, { ...good, at: -1 }, { ...good, at: '1' },
      { ...good, five_hour: null, seven_day: null }, { ...good, five_hour: { used: -1, resetsAt: 5 } },
      { ...good, five_hour: { used: 0.1, resetsAt: 0 } }, { ...good, five_hour: { used: 0.1, resetsAt: 5, more: 1 } },
      { ...good, seven_day: { used: 0.1 } }, { ...good, seven_day: [] },
    ];
    for (const bad of bads) {
      assert.equal(validReading(bad), false, JSON.stringify(bad));
      assert.equal(keepReading(bad as never, home), false, JSON.stringify(bad));
    }
    assert.equal(existsSync(join(home, '.selfwind')), false);
    assert.equal(validReading({ ...good, seven_day: null }), true);
  });
});

test('unreadable reading: no file, a file that is no JSON, a file that is no reading and a file of another seat give null', async () => {
  await inDir((home) => {
    assert.equal(lastReading('default', home), null);
    assert.equal(lastReading('../x', home), null);
    mkdirSync(dirname(readingFile('default', home)), { recursive: true });
    writeFileSync(readingFile('default', home), 'not json');
    assert.equal(lastReading('default', home), null);
    writeFileSync(readingFile('default', home), JSON.stringify({ seat: 'default' }));
    assert.equal(lastReading('default', home), null);
    writeFileSync(readingFile('default', home), JSON.stringify(reading('work', 1000)));
    assert.equal(lastReading('default', home), null);
  });
});

test('unkept reading: a reading that cannot be written gives false and throws nothing', async () => {
  await inDir((home) => {
    mkdirSync(join(home, '.selfwind'), { recursive: true });
    writeFileSync(join(home, '.selfwind', 'readings'), 'a file where the directory should be');
    assert.equal(keepReading(reading('default', 1000), home), false);
  });
});

test('reading text: both windows with their share, their reset and the age of the reading', () => {
  const now = new Date(2026, 11, 1, 9, 9, 0).getTime();
  const r = {
    seat: 'default', at: now - 125000,
    five_hour: { used: 0.16, resetsAt: new Date(2026, 11, 1, 11, 30, 0).getTime() },
    seven_day: { used: 0.184, resetsAt: new Date(2026, 11, 7, 16, 0, 0).getTime() },
  };
  assert.equal(readingText(r, now), '5h 16% (resets 11:30)  week 18% (resets Mon 16:00)  read 2 min ago');
});

test('reset window: a window whose reset has passed says so, and a window that is null shows a dash', () => {
  const now = new Date(2026, 11, 1, 12, 0, 0).getTime();
  const r = { seat: 'default', at: now, five_hour: { used: 0.8, resetsAt: now }, seven_day: null };
  assert.equal(readingText(r, now), '5h reset since  week -  read just now');
  const r2 = { seat: 'default', at: now, five_hour: null, seven_day: { used: 1.04, resetsAt: now + 1000 } };
  assert.equal(readingText(r2, now), '5h -  week 104% (resets 12:00)  read just now');
});

test('clock: a moment on the day of now is its time, on another day it carries its weekday', () => {
  const now = new Date(2026, 11, 1, 9, 0, 0).getTime();
  assert.equal(clock(new Date(2026, 11, 1, 23, 5, 0).getTime(), now), '23:05');
  assert.equal(clock(new Date(2026, 11, 2, 0, 30, 0).getTime(), now), 'Wed 00:30');
  assert.equal(clock(new Date(2026, 11, 6, 7, 0, 0).getTime(), now), 'Sun 07:00');
});

test('age: under a minute, minutes, hours and days', () => {
  const now = 10_000_000_000;
  assert.equal(age(now + 5000, now), 'just now');
  assert.equal(age(now - 59_999, now), 'just now');
  assert.equal(age(now - 60_000, now), '1 min ago');
  assert.equal(age(now - 3_599_999, now), '59 min ago');
  assert.equal(age(now - 3_600_000, now), '1 h ago');
  assert.equal(age(now - 172_799_999, now), '47 h ago');
  assert.equal(age(now - 172_800_000, now), '2 d ago');
});
