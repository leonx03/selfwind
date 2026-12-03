// The names of the failing tests in a suite output, read from both reporters of node --test:
// TAP lines "not ok <n> - <name>" and spec lines "✖ <name> (<time>ms)".

const TAP = /^\s*not ok \d+ - (.+?)\s*$/;
const SPEC = /^\s*✖ (.+?)(?: \(\d+(?:\.\d+)?ms\))?\s*$/;
const HEADER = /^failing tests:\s*\d*$/;

export function failingTests(output: string): string[] {
  const names: string[] = [];
  for (const line of output.split(/\r?\n/)) {
    const name = (TAP.exec(line) ?? SPEC.exec(line))?.[1];
    if (name === undefined || HEADER.test(name) || names.includes(name)) continue;
    names.push(name);
  }
  return names;
}
