export interface Verdict { pass: boolean; reasons: string[] }
export interface Pin { id: string; find: string; replace: string }

const UNREADABLE = 'unreadable verdict';

function unreadable(): Verdict {
  return { pass: false, reasons: [UNREADABLE] };
}

function normalize(text: string): string {
  return text.replace(/\r\n/g, '\n');
}

function isFenceOpen(line: string): boolean {
  return /^```[A-Za-z0-9_-]*$/.test(line.trimEnd());
}

function isFenceClose(line: string): boolean {
  return line.trimEnd() === '```';
}

export function parseVerdict(text: string): Verdict {
  try {
    if (typeof text !== 'string') return unreadable();
    const lines = normalize(text).trim().split('\n');
    let body = lines.join('\n');
    if (isFenceOpen(lines[0])) {
      if (lines.length < 3 || !isFenceClose(lines[lines.length - 1])) return unreadable();
      body = lines.slice(1, -1).join('\n');
    }
    const value: unknown = JSON.parse(body);
    if (typeof value !== 'object' || value === null || Array.isArray(value)) return unreadable();
    const record = value as Record<string, unknown>;
    const keys = Object.keys(record).sort();
    if (keys.length !== 2 || keys[0] !== 'reasons' || keys[1] !== 'verdict') return unreadable();
    const verdict = record.verdict;
    const reasons = record.reasons;
    if (verdict !== 'pass' && verdict !== 'fail') return unreadable();
    if (!Array.isArray(reasons) || !reasons.every((r) => typeof r === 'string')) return unreadable();
    return { pass: verdict === 'pass', reasons: reasons as string[] };
  } catch {
    return unreadable();
  }
}

function fencedBlocks(lines: string[]): string[][] {
  const blocks: string[][] = [];
  let current: string[] | null = null;
  for (const line of lines) {
    if (current === null) {
      if (isFenceOpen(line)) current = [];
    } else if (isFenceClose(line)) {
      blocks.push(current);
      current = null;
    } else {
      current.push(line);
    }
  }
  return blocks;
}

function parseArray(text: string): unknown[] | null {
  try {
    const value: unknown = JSON.parse(text);
    return Array.isArray(value) ? value : null;
  } catch {
    return null;
  }
}

function pinList(text: string): unknown[] {
  const normalized = normalize(text);
  const blocks = fencedBlocks(normalized.split('\n'));
  for (let i = blocks.length - 1; i >= 0; i--) {
    const list = parseArray(blocks[i].join('\n'));
    if (list !== null) return list;
  }
  const whole = parseArray(normalized.trim());
  return whole === null ? [] : whole;
}

export function parsePins(text: string, ids: string[]): Pin[] {
  try {
    if (typeof text !== 'string' || !Array.isArray(ids)) return [];
    const known = new Set<string>(ids);
    const seen = new Set<string>();
    const pins: Pin[] = [];
    for (const item of pinList(text)) {
      if (typeof item !== 'object' || item === null || Array.isArray(item)) continue;
      const { id, find, replace } = item as Record<string, unknown>;
      if (typeof id !== 'string' || typeof find !== 'string' || typeof replace !== 'string') continue;
      if (!known.has(id)) continue;
      if (seen.has(id)) continue;
      if (find === '' || replace === '') continue;
      if (/[\r\n]/.test(find) || /[\r\n]/.test(replace)) continue;
      if (find === replace) continue;
      seen.add(id);
      pins.push({ id, find, replace });
    }
    return pins;
  } catch {
    return [];
  }
}
