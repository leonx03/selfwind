// The seats of the home with their newest reading, for the board. Read only: it writes nothing, starts nothing
// and never reads anything inside a seat's directory.

import { existsSync, readFileSync } from 'node:fs';
import type { Reading } from './readings.ts';
import { lastReading } from './readings.ts';
import { ledgerFile, read } from './ledger.ts';
import { loadSeats, seatFile, seatUse, WINDOW_MS } from './seats.ts';

export interface SeatLine { name: string; reading: Reading | null; limitedUntil: number | null; tokens: number }
export interface SeatsView { now: number; error: string | null; seats: SeatLine[] }

export function seatsData(home: string, repos: string[], now: number): SeatsView {
  let text: string | null;
  try {
    text = existsSync(seatFile(home)) ? readFileSync(seatFile(home), 'utf8') : null;
  } catch (e) {
    return { now, error: (e as Error).message, seats: [] };
  }
  const loaded = loadSeats(text);
  if (loaded.errors.length > 0) return { now, error: loaded.errors.join('; '), seats: [] };

  const events = repos.flatMap((p) => {
    try {
      return read(ledgerFile(p));
    } catch {
      return [];
    }
  });
  const uses = seatUse(loaded.seats, events, now, WINDOW_MS);
  const seats: SeatLine[] = uses.map((u) => {
    const kept = lastReading(u.seat.name, home);
    const reading: Reading | null = u.reading !== null && (kept === null || u.reading.at > kept.at)
      ? { seat: u.seat.name, ...u.reading }
      : kept;
    return { name: u.seat.name, reading, limitedUntil: u.limitedUntil, tokens: u.tokens };
  });
  return { now, error: null, seats };
}
