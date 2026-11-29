// Seats: named harness config directories that a human logged into once.
// Selfwind never reads, copies or stores a credential. A seat only points a harness at a directory.

import os from 'node:os';
import path from 'node:path';

export interface Seat { name: string; harness: string; dir: string | null }
export interface SeatEvent { kind: string; at: number; seat?: string; until?: number; in?: number; out?: number; cache_read?: number; cache_write?: number }
export interface SeatUse { seat: Seat; tokens: number; limitedUntil: number | null }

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

export function seatUse(seats: Seat[], events: SeatEvent[], now: number, windowMs: number): SeatUse[] {
  const since = now - windowMs;
  return seats.map((seat) => {
    let tokens = 0;
    let limitedUntil: number | null = null;
    for (const e of events) {
      if (e.seat !== seat.name) continue;
      if (e.kind === 'session' && e.at > since) {
        for (const k of TOKEN_FIELDS) {
          const v = e[k];
          if (typeof v === 'number' && Number.isFinite(v)) tokens += v;
        }
      } else if (e.kind === 'limit' && typeof e.until === 'number' && e.until > now) {
        if (limitedUntil === null || e.until > limitedUntil) limitedUntil = e.until;
      }
    }
    return { seat, tokens, limitedUntil };
  });
}

export function pickSeat(seats: Seat[], events: SeatEvent[], now: number, windowMs: number): { seat: Seat } | { waitUntil: number } {
  if (seats.length === 0) throw new Error('pickSeat: no seats');
  const uses = seatUse(seats, events, now, windowMs);
  const free = uses.filter((u) => u.limitedUntil === null);
  if (free.length === 0) return { waitUntil: Math.min(...uses.map((u) => u.limitedUntil as number)) };
  free.sort((a, b) => a.tokens - b.tokens || (a.seat.name < b.seat.name ? -1 : a.seat.name > b.seat.name ? 1 : 0));
  return { seat: free[0].seat };
}
