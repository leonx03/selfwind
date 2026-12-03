// Seats: named harness config directories that a human logged into once.
// Selfwind never reads, copies or stores a credential. A seat only points a harness at a directory.

import os from 'node:os';
import path from 'node:path';
import type { Limit } from './ledger.ts';

export interface Seat { name: string; harness: string; dir: string | null }
// One window of a login: the share of it that is used, where 1 is all of it, and the moment it resets, in milliseconds.
export interface Window { used: number; resetsAt: number }
export interface SeatEvent { kind: string; at: number; seat?: string; until?: number; model?: string; in?: number; out?: number; cache_read?: number; cache_write?: number; five_hour?: unknown; seven_day?: unknown }
// What the newest session line of a seat with a reading says: how full its login was, and when.
export interface SeatReading { at: number; five_hour: Window | null; seven_day: Window | null }
export interface SeatUse { seat: Seat; tokens: number; limitedUntil: number | null; reading: SeatReading | null; room: number }

export const WINDOW_MS = 18000000; // five hours

const FIELDS = ['name', 'harness', 'dir'];
const NAME_RE = /^[a-z0-9][a-z0-9-]*$/;
const TOKEN_FIELDS = ['in', 'out', 'cache_read', 'cache_write'] as const;

export function seatFile(home: string = os.homedir()): string {
  return path.join(home, '.selfwind', 'seats.json');
}

export function loadSeats(text: string | null): { seats: Seat[]; errors: string[] } {
  if (text === null) {
    return { seats: [{ name: 'default', harness: 'claude-code', dir: null }], errors: [] };
  }
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { seats: [], errors: ['seat file: not valid JSON'] };
  }
  if (!Array.isArray(data) || data.length === 0) {
    return { seats: [], errors: ['seat file: must be a JSON array of at least one seat'] };
  }

  const errors: string[] = [];
  const seats: Seat[] = [];
  const names = new Set<string>();

  data.forEach((raw: unknown, i: number) => {
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
      errors.push(`seat #${i + 1}: must be an object`);
      return;
    }
    const o = raw as Record<string, unknown>;
    const label = typeof o.name === 'string' ? `seat ${JSON.stringify(o.name)}` : `seat #${i + 1}`;
    const before = errors.length;

    for (const k of Object.keys(o)) {
      if (!FIELDS.includes(k)) errors.push(`${label}: unknown field ${JSON.stringify(k)}`);
    }
    for (const f of FIELDS) {
      if (!(f in o)) errors.push(`${label}: missing field ${f}`);
    }
    if ('name' in o) {
      if (typeof o.name !== 'string' || !NAME_RE.test(o.name)) {
        errors.push(`${label}: field name must match ${NAME_RE.source}`);
      } else if (names.has(o.name)) {
        errors.push(`${label}: field name is not unique`);
      }
    }
    if ('harness' in o && o.harness !== 'claude-code') {
      errors.push(`${label}: field harness must be claude-code`);
    }
    if ('dir' in o && o.dir !== null && (typeof o.dir !== 'string' || !path.isAbsolute(o.dir))) {
      errors.push(`${label}: field dir must be null or an absolute path`);
    }

    if (errors.length === before) {
      const name = o.name as string;
      names.add(name);
      seats.push({ name, harness: o.harness as string, dir: o.dir as string | null });
    }
  });

  if (errors.length > 0) return { seats: [], errors };
  return { seats, errors: [] };
}

function windowOf(v: unknown): Window | null {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return null;
  const w = v as Record<string, unknown>;
  if (typeof w.used !== 'number' || !Number.isFinite(w.used) || w.used < 0) return null;
  if (typeof w.resetsAt !== 'number' || !Number.isFinite(w.resetsAt) || w.resetsAt <= 0) return null;
  return { used: w.used, resetsAt: w.resetsAt };
}

// The part of a session line that keeps what the harness said about the login: its two windows, or nothing when it said nothing.
export function readingFields(limits: { five_hour: Window | null; seven_day: Window | null } | null | undefined): { five_hour?: Window | null; seven_day?: Window | null } {
  if (limits === null || limits === undefined) return {};
  return { five_hour: limits.five_hour, seven_day: limits.seven_day };
}

// The share of a login that is still free, from 0 to 1: 1 minus the fuller of its two windows.
// A window whose reset has passed counts as empty, and so does a window that is null. Without a reading the room is 1.
export function roomOf(reading: SeatReading | null, now: number): number {
  if (reading === null) return 1;
  const used = (w: Window | null): number => (w === null || w.resetsAt <= now ? 0 : Math.min(1, w.used));
  return 1 - Math.max(used(reading.five_hour), used(reading.seven_day));
}

// Whether a limit line holds for a caller with this model. A line without a model is the seat's and holds for all; a line with one holds only for that model.
function limitHolds(e: SeatEvent, model: string | undefined): boolean {
  return e.model === undefined || (model !== undefined && e.model === model);
}

export function seatUse(seats: Seat[], events: SeatEvent[], now: number, windowMs: number, model?: string): SeatUse[] {
  const since = now - windowMs;
  return seats.map((seat) => {
    let tokens = 0;
    let limitedUntil: number | null = null;
    let reading: SeatReading | null = null;
    for (const e of events) {
      if (e.seat !== seat.name) continue;
      if (e.kind === 'session') {
        const five_hour = windowOf(e.five_hour);
        const seven_day = windowOf(e.seven_day);
        const reads = five_hour !== null || seven_day !== null;
        if (reads && (reading === null || e.at >= reading.at)) reading = { at: e.at, five_hour, seven_day };
      }
      if (e.kind === 'session' && e.at > since) {
        for (const k of TOKEN_FIELDS) {
          const v = e[k];
          if (typeof v === 'number' && Number.isFinite(v)) tokens += v;
        }
      } else if (e.kind === 'limit' && typeof e.until === 'number' && e.until > now && limitHolds(e, model)) {
        if (limitedUntil === null || e.until > limitedUntil) limitedUntil = e.until;
      }
    }
    return { seat, tokens, limitedUntil, reading, room: roomOf(reading, now) };
  });
}

export function pickSeat(seats: Seat[], events: SeatEvent[], now: number, windowMs: number, model?: string): { seat: Seat } | { waitUntil: number } {
  if (seats.length === 0) throw new Error('pickSeat: no seats');
  const uses = seatUse(seats, events, now, windowMs, model);
  const free = uses.filter((u) => u.limitedUntil === null);
  if (free.length === 0) return { waitUntil: Math.min(...uses.map((u) => u.limitedUntil as number)) };
  free.sort((a, b) => b.room - a.room || a.tokens - b.tokens || (a.seat.name < b.seat.name ? -1 : a.seat.name > b.seat.name ? 1 : 0));
  return { seat: free[0].seat };
}

// The first level from `from` on, in the order of `models`, that has a free seat for its model, with that seat.
// When no such level has one, the smallest wait among those levels.
export function pickModel(seats: Seat[], events: SeatEvent[], now: number, windowMs: number, models: [string, string][], from: number): { seat: Seat; level: number } | { waitUntil: number } {
  if (models.length === 0) throw new Error('pickModel: no models');
  if (!Number.isInteger(from) || from < 0 || from >= models.length) throw new Error('pickModel: from is outside the models');
  let waitUntil = Infinity;
  for (let level = from; level < models.length; level++) {
    const picked = pickSeat(seats, events, now, windowMs, models[level][0]);
    if ('seat' in picked) return { seat: picked.seat, level };
    waitUntil = Math.min(waitUntil, picked.waitUntil);
  }
  return { waitUntil };
}

// The limit line of a session that was limited: until its reset, or an hour on when the harness gave none.
// It names the model only when the limit was the model's; otherwise it is the seat's.
export function limitLine(seat: string, model: string, r: { limitModel?: boolean; resetAt: number | null }, now: number): Limit {
  const line: Limit = { kind: 'limit', at: now, seat, until: r.resetAt ?? now + 3600000 };
  if (r.limitModel === true) line.model = model;
  return line;
}
