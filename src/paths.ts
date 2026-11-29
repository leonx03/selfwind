// A relative, forward-slash path that is safe to write inside a repo on Windows and POSIX.
const DEVICE = /^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(\.|$)/i;

export function safePath(p: string): boolean {
  if (p.length === 0) return false;
  if (p.startsWith('/')) return false;
  if (p.includes('\\')) return false;
  if (p.includes(':')) return false;
  if (/[\u0000-\u001f]/.test(p)) return false;
  if (/[*?"<>|]/.test(p)) return false;
  return p.split('/').every((s) => {
    if (s === '' || s === '.' || s === '..') return false;
    if (/[ .]$/.test(s) && !/^\.\.?$/.test(s)) return false;
    if (DEVICE.test(s)) return false;
    return true;
  });
}
