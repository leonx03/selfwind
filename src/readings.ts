// The last reading of each seat: how full its login was when the harness last said so.
// One small file per seat under the home directory, shared by every repo.

import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import { dirname, join } from 'node:path';

export interface Window { used: number; resetsAt: number }
export interface Reading { seat: string; at: number; five_hour: Window | null; seven_day: Window | null }

const SEAT_RE = /^[a-z0-9][a-z0-9-]*$/;
const FIELDS = ['seat', 'at', 'five_hour', 'seven_day'];
const WINDOW_FIELDS = ['used', 'resetsAt'];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const hasOnly = (o: Record<string, unknown>, fields: string[]): boolean => {
  const keys = Object.keys(o);
  return keys.length === fields.length && fields.every((f) => keys.includes(f));
};

// <home>/.selfwind/readings/<seat>.json
export function readingFile(seat: string, home: string = os.homedir()): string {
  return join(home, '.selfwind', 'readings', `${seat}.json`);
}

function validWindow(v: unknown): boolean {
  if (v === null) return true;
  if (!isRecord(v) || !hasOnly(v, WINDOW_FIELDS)) return false;
  if (typeof v.used !== 'number' || !Number.isFinite(v.used) || v.used < 0) return false;
  return typeof v.resetsAt === 'number' && Number.isFinite(v.resetsAt) && v.resetsAt > 0;
}

export function validReading(v: unknown): v is Reading {
  if (!isRecord(v) || !hasOnly(v, FIELDS)) return false;
  if (typeof v.seat !== 'string' || !SEAT_RE.test(v.seat)) return false;
  if (typeof v.at !== 'number' || !Number.isFinite(v.at) || v.at < 0) return false;
  if (!validWindow(v.five_hour) || !validWindow(v.seven_day)) return false;
  return v.five_hour !== null || v.seven_day !== null;
}

// Keeps a reading as the last one of its seat. Never throws: false when it is not valid or cannot be written.
export function keepReading(reading: Reading, home: string = os.homedir()): boolean {
  if (!validReading(reading)) return false;
  const file = readingFile(reading.seat, home);
  const tmp = `${file}.${process.pid}.tmp`;
  try {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(tmp, `${JSON.stringify(reading)}\n`);
    renameSync(tmp, file);
    return true;
  } catch {
    try {
      rmSync(tmp, { force: true });
    } catch {
      // nothing was written
    }
    return false;
  }
}

// The last reading of a seat. null when there is none, or its file does not hold a valid reading of that seat.
export function lastReading(seat: string, home: string = os.homedir()): Reading | null {
  if (!SEAT_RE.test(seat)) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(readFileSync(readingFile(seat, home), 'utf8'));
  } catch {
    return null;
  }
  if (!validReading(parsed) || parsed.seat !== seat) return null;
  return parsed;
}

const two = (n: number): string => String(n).padStart(2, '0');

// A moment in local time: "11:30" on the day of now, "Mon 16:00" on another day.
export function clock(ms: number, now: number): string {
  const d = new Date(ms);
  const n = new Date(now);
  const time = `${two(d.getHours())}:${two(d.getMinutes())}`;
  const sameDay = d.getFullYear() === n.getFullYear() && d.getMonth() === n.getMonth() && d.getDate() === n.getDate();
  return sameDay ? time : `${DAYS[d.getDay()]} ${time}`;
}

// How long ago: "just now", "5 min ago", "3 h ago", "2 d ago".
export function age(at: number, now: number): string {
  const s = Math.max(0, Math.floor((now - at) / 1000));
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 172800) return `${Math.floor(s / 3600)} h ago`;
  return `${Math.floor(s / 86400)} d ago`;
}

function windowText(label: string, w: Window | null, now: number): string {
  if (w === null) return `${label} -`;
  if (w.resetsAt <= now) return `${label} reset since`;
  return `${label} ${Math.round(w.used * 100)}% (resets ${clock(w.resetsAt, now)})`;
}

// A reading as `selfwind seats` shows it: both windows and how old the reading is.
export function readingText(r: Reading, now: number): string {
  return `${windowText('5h', r.five_hour, now)}  ${windowText('week', r.seven_day, now)}  read ${age(r.at, now)}`;
}
