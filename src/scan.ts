export interface Finding {
  file: string;
  line: number;
  shape: string;
  hint: string;
}

interface Shape {
  name: string;
  re: RegExp;
  group: number;
}

// One line per shape. The generic shape reports its quoted value (group 2).
const SHAPES: Shape[] = [
  { name: 'private-key', re: /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY(?: BLOCK)?-----/, group: 0 },
  { name: 'github-token', re: /\b(?:gh[pousr]_[A-Za-z0-9]{36}|github_pat_[A-Za-z0-9_]{22,})\b/, group: 0 },
  { name: 'anthropic-key', re: /\bsk-ant-[A-Za-z0-9_-]{20,}/, group: 0 },
  { name: 'aws-access-key-id', re: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/, group: 0 },
  { name: 'slack-token', re: /\bxox[baprs]-[A-Za-z0-9-]{10,}/, group: 0 },
  { name: 'stripe-live-key', re: /\b(?:sk|rk)_live_[A-Za-z0-9]{16,}/, group: 0 },
  { name: 'google-api-key', re: /\bAIza[0-9A-Za-z_-]{35}\b/, group: 0 },
  { name: 'npm-token', re: /\bnpm_[A-Za-z0-9]{36}\b/, group: 0 },
  { name: 'jwt', re: /\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/, group: 0 },
  { name: 'generic', re: /\b[\w-]{0,64}(?:key|secret|token|password)[\w-]{0,64}['"]?\s*[:=]\s*(['"])([^'"\s]{20,})\1/i, group: 2 },
];

// Global copies, made once: matchAll needs the g flag.
const SCANNERS: Shape[] = SHAPES.map((s) => ({ ...s, re: new RegExp(s.re.source, s.re.flags + 'g') }));

function bitsPerChar(value: string): number {
  const counts = new Map<string, number>();
  for (const ch of value) counts.set(ch, (counts.get(ch) ?? 0) + 1);
  let bits = 0;
  for (const n of counts.values()) bits -= (n / value.length) * Math.log2(n / value.length);
  return bits;
}

function hintOf(value: string): string {
  return value.slice(0, 4) + '…' + value.length;
}

function scanLine(text: string, file: string, line: number, out: Finding[]): void {
  for (const shape of SCANNERS) {
    for (const m of text.matchAll(shape.re)) {
      const value = m[shape.group];
      if (shape.name === 'generic' && bitsPerChar(value) < 3.5) continue;
      out.push({ file, line, shape: shape.name, hint: hintOf(value) });
    }
  }
}

export function scan(text: string, file = ''): Finding[] {
  const out: Finding[] = [];
  const lines = text.split('\n');
  for (let i = 0; i < lines.length; i++) scanLine(lines[i], file, i + 1, out);
  return out;
}

export function scanDiff(diff: string): Finding[] {
  const out: Finding[] = [];
  let file = '';
  let oldLeft = 0;
  let newLeft = 0;
  let newLine = 0;
  for (const line of diff.split('\n')) {
    if (oldLeft === 0 && newLeft === 0) {
      if (line.startsWith('+++ ')) {
        // Git adds one TAB after a path that holds a space.
        const path = line.slice(4).replace(/\t$/, '');
        file = path === '/dev/null' ? '' : path.replace(/^b\//, '');
        continue;
      }
      const h = /^@@ -\d+(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(line);
      if (h !== null) {
        oldLeft = h[1] === undefined ? 1 : Number(h[1]);
        newLine = Number(h[2]);
        newLeft = h[3] === undefined ? 1 : Number(h[3]);
      }
      continue;
    }
    if (line.startsWith('+')) {
      if (file !== '') scanLine(line.slice(1), file, newLine, out);
      newLine++;
      newLeft--;
    } else if (line.startsWith('-')) {
      oldLeft--;
    } else if (line.startsWith('\\')) {
      // "\ No newline at end of file" counts as nothing.
    } else {
      oldLeft--;
      newLeft--;
      newLine++;
    }
  }
  return out;
}
