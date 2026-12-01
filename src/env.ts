// The clean environment a session or a git child process starts from.
// Only allowlisted names pass, then fixed values, then extras. Nothing else.

const WIN = process.platform === 'win32';

export const ALLOWED: readonly string[] = [
  'PATH', 'PATHEXT', 'SystemRoot', 'SystemDrive', 'windir', 'ComSpec',
  'TEMP', 'TMP', 'TMPDIR', 'HOME', 'USERPROFILE', 'HOMEDRIVE', 'HOMEPATH',
  'APPDATA', 'LOCALAPPDATA', 'ProgramData', 'ProgramFiles',
  'NUMBER_OF_PROCESSORS', 'PROCESSOR_ARCHITECTURE', 'OS',
  'LANG', 'LC_ALL', 'TZ', 'TERM', 'SHELL', 'USER', 'USERNAME', 'LOGNAME',
];

const SECRET = /TOKEN|SECRET|PASSWORD|PASSWD|CREDENTIAL|API_?KEY|PRIVATE_?KEY|AUTH/i;

// With no system and no global git config there is no credential helper, so nothing can push.
const FIXED: Record<string, string> = {
  GIT_TERMINAL_PROMPT: '0',
  GIT_CONFIG_NOSYSTEM: '1',
  GIT_CONFIG_GLOBAL: WIN ? 'NUL' : '/dev/null',
  GCM_INTERACTIVE: 'never',
  NO_COLOR: '1',
  SELFWIND_FACTORY: '1',
};

function sameName(a: string, b: string): boolean {
  return WIN ? a.toUpperCase() === b.toUpperCase() : a === b;
}

function setName(out: Record<string, string>, name: string, value: string): void {
  for (const key of Object.keys(out)) if (sameName(key, name)) delete out[key];
  out[name] = value;
}

export function cleanEnv(
  parent: Record<string, string | undefined>,
  extra: Record<string, string> = {},
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [name, value] of Object.entries(parent)) {
    if (value === undefined) continue;
    if (ALLOWED.some((a) => sameName(a, name))) setName(out, name, value);
  }
  for (const [name, value] of Object.entries(FIXED)) setName(out, name, value);
  for (const [name, value] of Object.entries(extra)) {
    if (SECRET.test(name)) throw new Error(`refusing secret-looking variable: ${name}`);
    setName(out, name, value);
  }
  return out;
}
