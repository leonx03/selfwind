// The looks of a checkpoint: pictures of the board as built and of its artboard, at desktop and phone width.
// The board runs in a home of its own with demo data; a browser that is already on the machine makes the pictures.

import { spawn } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, posix, win32 } from 'node:path';
import { pathToFileURL } from 'node:url';
import { cleanEnv } from './env.ts';
import { run } from './proof.ts';

export const PHONE_WIDTH = 390;
export const BOARD_START_MS = 30000;
export const SHOT_MS = 60000;
export const BOARD_ARTBOARD = 'design/project/Board.dc.html';
export const BOARD_SOURCES: readonly string[] = ['src/board.ts', 'src/boardplan.ts', 'src/boardwords.ts'];

// A checkpoint needs a look when one of its files is part of the design or of the board page.
export function needsLook(owned: string[]): boolean {
  return owned.some((p) => p.startsWith('design/') || BOARD_SOURCES.includes(p));
}

// The browser to make pictures with: SELFWIND_BROWSER first, then the usual places for Edge or Chrome.
export function findBrowser(
  env: Record<string, string | undefined>,
  platform: NodeJS.Platform,
  exists: (path: string) => boolean,
): string | null {
  const override = env.SELFWIND_BROWSER;
  if (override === 'none') return null;
  if (override && exists(override)) return override;
  let candidates: string[] = [];
  if (platform === 'win32') {
    const drive = (env.SystemDrive ?? 'C:') + '\\';
    const pf86 = env['ProgramFiles(x86)'] ?? win32.join(drive, 'Program Files (x86)');
    const pf = env.ProgramFiles ?? win32.join(drive, 'Program Files');
    candidates = [
      win32.join(pf86, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
      win32.join(pf, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
      win32.join(pf, 'Google', 'Chrome', 'Application', 'chrome.exe'),
      win32.join(pf86, 'Google', 'Chrome', 'Application', 'chrome.exe'),
    ];
    if (env.LOCALAPPDATA) candidates.push(win32.join(env.LOCALAPPDATA, 'Google', 'Chrome', 'Application', 'chrome.exe'));
  } else if (platform === 'darwin') {
    candidates = [
      '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    ];
  } else {
    const names = ['microsoft-edge', 'google-chrome', 'chromium', 'chromium-browser'];
    for (const dir of (env.PATH ?? '').split(':').filter((d) => d !== '')) {
      for (const name of names) candidates.push(posix.join(dir, name));
    }
  }
  return candidates.find((c) => exists(c)) ?? null;
}

// Fills an artboard template from vals. This function is copied into the artboard page as source text,
// so it uses nothing outside its own body and its source holds no closing-tag opener.
export function fillTemplate(template, vals) {
  const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ESC[c]);
  const exprOf = (v) => {
    const m = /\{\{\s*([^}]*?)\s*\}\}/.exec(String(v));
    return m ? m[1] : String(v).trim();
  };
  const attrOf = (text, name) => {
    const m = new RegExp('(?:^|\\s)' + name + '\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\')').exec(text);
    return m ? (m[1] !== undefined ? m[1] : m[2]) : '';
  };
  const resolve = (expr, scopes) => {
    const parts = String(expr).split('.');
    let v;
    for (let i = scopes.length - 1; i >= 0; i--) {
      if (Object.prototype.hasOwnProperty.call(scopes[i], parts[0])) {
        v = scopes[i][parts[0]];
        break;
      }
    }
    for (let j = 1; j < parts.length && v != null; j++) v = v[parts[j]];
    return v;
  };
  const dropAttrs = (tag) => tag.replace(/(\s+)([^\s=>\/]+)(\s*=\s*("[^"]*"|'[^']*'|[^\s>]*))?/g, (all, sp, name) => (/^(on|hint-)/i.test(name) ? '' : all));
  const fillText = (s, scopes) => s
    .replace(/<[a-zA-Z][^>]*>/g, dropAttrs)
    .replace(/\{\{\s*([^}]*?)\s*\}\}/g, (all, p) => {
      const v = resolve(p, scopes);
      return v == null || typeof v === 'function' ? '' : esc(v);
    });

  const root = { name: '', kids: [] };
  const stack = [root];
  const re = /<(\/?)(sc-for|sc-if)\b([^>]*)>/g;
  let last = 0;
  let m;
  while ((m = re.exec(template)) !== null) {
    const top = stack[stack.length - 1];
    if (m.index > last) top.kids.push({ t: 'text', s: template.slice(last, m.index) });
    last = re.lastIndex;
    if (m[1]) {
      if (top.name === m[2]) stack.pop();
      continue;
    }
    const node = m[2] === 'sc-for'
      ? { t: 'for', name: m[2], list: attrOf(m[3], 'list'), as: attrOf(m[3], 'as') || 'item', kids: [] }
      : { t: 'if', name: m[2], value: attrOf(m[3], 'value'), kids: [] };
    top.kids.push(node);
    if (!/\/\s*$/.test(m[3])) stack.push(node);
  }
  if (last < template.length) stack[stack.length - 1].kids.push({ t: 'text', s: template.slice(last) });

  const render = (kids, scopes) => kids.map((k) => {
    if (k.t === 'text') return fillText(k.s, scopes);
    if (k.t === 'if') return resolve(exprOf(k.value), scopes) ? render(k.kids, scopes) : '';
    const list = resolve(exprOf(k.list), scopes);
    if (!Array.isArray(list)) return '';
    return list.map((item) => {
      const sc = {};
      sc[k.as] = item;
      return render(k.kids, scopes.concat([sc]));
    }).join('');
  }).join('');
  return render(root.kids, [vals || {}]);
}

// The page that shows an artboard as a plain page: its helmet, its component and the first state of the component.
export function artboardPage(dcHtml: string): { html: string; width: number; height: number } {
  const helmetMatch = /<helmet>([\s\S]*?)<\/helmet>/.exec(dcHtml);
  const helmet = helmetMatch ? helmetMatch[1] : '';
  const xdc = /<x-dc>([\s\S]*?)<\/x-dc>/.exec(dcHtml);
  const template = (xdc ? xdc[1] : '').replace(/<helmet>[\s\S]*?<\/helmet>/, '').trim();
  const scriptMatch = /<script type="text\/x-dc" data-dc-script[^>]*>([\s\S]*?)<\/script>/.exec(dcHtml);
  const component = scriptMatch ? scriptMatch[1] : '';
  const propsMatch = /data-dc-script[^>]*data-props='([^']*)'/.exec(dcHtml);
  let width = 1280;
  let height = 1400;
  if (propsMatch) {
    try {
      const preview = JSON.parse(propsMatch[1]).$preview ?? {};
      if (typeof preview.width === 'number') width = preview.width;
      if (typeof preview.height === 'number') height = preview.height;
    } catch {
      // Malformed props keep the default size.
    }
  }
  const noClose = (text: string) => text.replace(/<\//g, '<\\/');
  const script = [
    'class DCLogic { constructor(props) { this.props = props || {}; this.state = {}; } setState(p) { Object.assign(this.state, typeof p === \'function\' ? p(this.state) : p); } }',
    noClose(component),
    `const fillTemplate = ${noClose(fillTemplate.toString())};`,
    'const c = new Component({}); const vals = Object.assign({}, c.state, typeof c.renderVals === \'function\' ? c.renderVals() : {});',
    `document.getElementById('dc-root').innerHTML = fillTemplate(${noClose(JSON.stringify(template))}, vals);`,
  ].join('\n');
  const html = `<!doctype html>\n<html>\n<head>\n<meta charset="utf-8">${helmet}\n</head>\n<body>\n<div id="dc-root"></div>\n<script>\n${script}\n</script>\n</body>\n</html>\n`;
  return { html, width, height };
}

export interface Picture { name: string; file: string }
export type Shoot = (o: { browser: string; url: string; width: number; height: number; file: string; deadlineMs: number }) => Promise<boolean>;
export type Runner = (argv: string[], opts: { cwd: string; env?: Record<string, string>; timeoutMs?: number }) => Promise<{ code: number | null }>;

// A folder the browser still holds stays behind in the temp folder; it must not replace the result of the look.
function removeQuietly(dir: string): void {
  try {
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  } catch {
    // Left for the system to clear.
  }
}

// Takes one picture in a headless browser, in a profile folder of its own that is removed afterwards.
export function makeShoot(runner: Runner = run): Shoot {
  return async (o) => {
    const profile = mkdtempSync(join(tmpdir(), 'selfwind-look-'));
    try {
      const r = await runner([
        o.browser,
        '--headless=new',
        '--disable-gpu',
        '--hide-scrollbars',
        '--no-first-run',
        '--no-default-browser-check',
        `--user-data-dir=${profile}`,
        `--window-size=${o.width},${o.height}`,
        '--timeout=5000',
        `--screenshot=${o.file}`,
        o.url,
      ], { cwd: profile, env: cleanEnv(process.env), timeoutMs: o.deadlineMs });
      return r.code === 0 && existsSync(o.file) && statSync(o.file).size > 0;
    } finally {
      removeQuietly(profile);
    }
  };
}

export type LookResult = { pictures: Picture[] } | { skipped: string } | { failed: string };
export interface LookDeps { browser?: string | null; shoot?: Shoot; boardCommand?: string[]; startMs?: number }

// Starts the board of the folder with demo data and takes its four pictures into outDir.
export async function takePictures(work: string, outDir: string, deps: LookDeps = {}): Promise<LookResult> {
  const browser = deps.browser !== undefined ? deps.browser : findBrowser(process.env, process.platform, existsSync);
  if (browser === null) return { skipped: 'no Edge or Chrome found' };
  const artboardPath = join(work, BOARD_ARTBOARD);
  if (!existsSync(artboardPath) || !existsSync(join(work, 'src', 'cmd', 'board.ts'))) {
    return { skipped: 'no board screen in this folder' };
  }
  const page = artboardPage(readFileSync(artboardPath, 'utf8'));
  const tmp = mkdtempSync(join(tmpdir(), 'selfwind-look-'));
  const command = deps.boardCommand ?? [process.execPath, join(work, 'bin', 'selfwind.ts'), 'board', '--demo'];
  const child: ChildProcess = spawn(command[0], [...command.slice(1), join(tmp, 'home')], {
    cwd: work,
    env: cleanEnv(process.env, { HOME: tmp, USERPROFILE: tmp }),
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });
  const exited = new Promise<void>((resolveExit) => child.once('exit', () => resolveExit()));
  let stderr = '';
  child.stderr?.on('data', (d: Buffer) => { stderr = (stderr + d).slice(-2000); });
  try {
    const url = await new Promise<string | null>((resolveUrl) => {
      let buf = '';
      const timer = setTimeout(() => resolveUrl(null), deps.startMs ?? BOARD_START_MS);
      child.stdout?.on('data', (d: Buffer) => {
        buf = (buf + d).slice(-4000);
        const m = /board: (http:\/\/127\.0\.0\.1:\d+\/)/.exec(buf);
        if (m) {
          clearTimeout(timer);
          resolveUrl(m[1]);
        }
      });
      child.once('close', () => {
        clearTimeout(timer);
        resolveUrl(null);
      });
    });
    if (url === null) {
      const lines = stderr.trim().split('\n').slice(-5).join('\n');
      return { failed: 'the board did not start: ' + lines };
    }
    const fileUrl = pathToFileURL(join(tmp, 'artboard.html')).href;
    writeFileSync(join(tmp, 'artboard.html'), page.html);
    mkdirSync(outDir, { recursive: true });
    const shoot = deps.shoot ?? makeShoot();
    const shots = [
      { name: 'board-desktop', url, width: page.width },
      { name: 'board-phone', url, width: PHONE_WIDTH },
      { name: 'artboard-desktop', url: fileUrl, width: page.width },
      { name: 'artboard-phone', url: fileUrl, width: PHONE_WIDTH },
    ];
    const pictures: Picture[] = [];
    for (const s of shots) {
      const file = join(outDir, s.name + '.png');
      const ok = await shoot({ browser, url: s.url, width: s.width, height: page.height, file, deadlineMs: SHOT_MS });
      if (!ok) return { skipped: 'the browser made no picture of ' + s.name };
      pictures.push({ name: s.name, file });
    }
    return { pictures };
  } finally {
    if (child.exitCode === null && child.signalCode === null) child.kill();
    await exited;
    removeQuietly(tmp);
  }
}
