// The plan panel: what the board shows of one plan, from the ledger summary and the plan or goal file, escaped.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PLAN_ID } from './cmd/answer.ts';
import { goalFile } from './align.ts';
import { read, ledgerFile, summary } from './ledger.ts';
import { viewRepoAsync } from './overview.ts';
import { loadPlan } from './plan.ts';
import { readReplies } from './replies.ts';
import type { Checkpoint } from './plan.ts';
import { readRepos, sameRepo } from './repos.ts';
import { branchName, gitAsync } from './tree.ts';
import { listImages } from './attachments.ts';
import { escapeHtml, numberOf, questionHtml, titleOf } from './board.ts';
import { KIND_LABEL, stopLogFile } from './stop.ts';
import type { Stop } from './stop.ts';
import type { BoardState } from './status.ts';

export interface PanelReply { status: number; body: string }

const WALL_TITLE = 'The wall time of its sessions added up. Sessions that ran side by side each count.';
const LOG_TAIL = 65536;

function refuse(status: number, body: string): PanelReply {
  return { status, body };
}

function pad2(n: number): string {
  return n < 10 ? `0${n}` : `${n}`;
}

// 42s, 3m 05s or 1h 02m: the wall time, rounded to whole seconds.
export function duration(ms: number): string {
  const total = Math.round(ms / 1000);
  if (total < 60) return `${total}s`;
  if (total < 3600) return `${Math.floor(total / 60)}m ${pad2(total % 60)}s`;
  return `${Math.floor(total / 3600)}h ${pad2(Math.floor((total % 3600) / 60))}m`;
}

// Inline marks on text that is already escaped: `code` and **bold**. Code spans are left alone by the bold rule.
function inline(escaped: string): string {
  return escaped
    .split(/(`[^`]*`)/)
    .map((part, i) => {
      if (i % 2 === 1) return `<code>${part.slice(1, -1)}</code>`;
      return part.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
    })
    .join('');
}

// The plan text as HTML. Every line is escaped before any tag is added.
export function markdownHtml(text: string): string {
  const out: string[] = [];
  let para: string[] = [];
  let list: { kind: 'ul' | 'ol'; items: string[] } | null = null;

  const endPara = (): void => {
    if (para.length > 0) out.push(`<p>${inline(para.join(' '))}</p>`);
    para = [];
  };
  const endList = (): void => {
    if (list === null) return;
    const items = list.items.map((t) => `<li>${inline(t)}</li>`).join('');
    out.push(`<${list.kind}>${items}</${list.kind}>`);
    list = null;
  };
  const endBlocks = (): void => {
    endPara();
    endList();
  };

  const lines = text.split(/\r?\n/);
  let i = 0;
  while (i < lines.length) {
    const raw = lines[i];
    const line = escapeHtml(raw);
    i += 1;

    if (raw.trim().startsWith('```')) {
      endBlocks();
      const body: string[] = [];
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        body.push(escapeHtml(lines[i]));
        i += 1;
      }
      i += 1; // the closing fence, if there is one
      out.push(`<pre><code>${body.join('\n')}</code></pre>`);
      continue;
    }

    const heading = /^(#{1,6}) /.exec(raw);
    if (heading !== null) {
      endBlocks();
      const level = heading[1].length <= 2 ? heading[1].length + 2 : 5;
      out.push(`<h${level}>${inline(escapeHtml(raw.slice(heading[1].length + 1)))}</h${level}>`);
      continue;
    }

    if (raw.trim() === '') {
      endBlocks();
      continue;
    }

    const bullet = /^\s*[-*] /.exec(raw);
    const number = /^\s*\d+\. /.exec(raw);
    if (bullet !== null || number !== null) {
      endPara();
      const kind: 'ul' | 'ol' = bullet !== null ? 'ul' : 'ol';
      const start = (bullet ?? number) as RegExpExecArray;
      if (list !== null && list.kind !== kind) endList();
      if (list === null) list = { kind, items: [] };
      list.items.push(escapeHtml(raw.slice(start[0].length)));
      continue;
    }

    if (list !== null && /^ {2}/.test(raw)) {
      const items: string[] = list.items;
      items[items.length - 1] = `${items[items.length - 1]} ${line.trim()}`;
      continue;
    }

    endList();
    para.push(line.trim());
  }
  endBlocks();
  return out.join('');
}

// The end of a stop log: its last 64 KiB, cut at a line break, with the cut said first. Escaped.
function logText(text: string): string {
  if (text.length <= LOG_TAIL) return escapeHtml(text);
  const tail = text.slice(text.length - LOG_TAIL);
  const at = tail.indexOf('\n');
  const whole = at >= 0 ? tail.slice(at + 1) : tail;
  return escapeHtml(`(the start of the log is cut)\n${whole}`);
}

// The step chips of a plan: each checkpoint, the kind of its stop, and merge pending until it ships.
export function stepChips(checkpoints: Checkpoint[], state: BoardState, stop: Stop | undefined): string[] {
  const steps = checkpoints.map(
    (c) => `<span class="step" data-step="${c.status === 'done' ? 'done' : 'open'}">${escapeHtml(c.id)} ${escapeHtml(c.status)}</span>`,
  );
  if (stop !== undefined) steps.push(`<span class="step" data-step="red">${escapeHtml(KIND_LABEL[stop.kind])}</span>`);
  if (checkpoints.length > 0 && checkpoints.every((c) => c.status === 'done') && state !== 'Shipped') {
    steps.push('<span class="step" data-step="pending">merge pending</span>');
  }
  return steps;
}

// The thumbnails of the named images, each a link to the full image through /attachment.
function thumbsHtml(root: string, id: string, names: string[]): string {
  return names
    .map((name) => {
      const src = escapeHtml(`/attachment?repo=${encodeURIComponent(root)}&id=${encodeURIComponent(id)}&name=${encodeURIComponent(name)}`);
      return `<a class="thumb" href="${src}" target="_blank" rel="noopener"><img src="${src}" alt="${escapeHtml(name)}" loading="lazy"></a>`;
    })
    .join('');
}

// The images of the goal of a plan, before its text. Empty when it has none.
function goalImagesHtml(root: string, id: string): string {
  const names = listImages(root, id).filter((n) => n.startsWith('goal-'));
  if (names.length === 0) return '';
  return `<section class="images" aria-label="Images of the goal">${thumbsHtml(root, id, names)}</section>`;
}

// The replies of a plan or goal, oldest first, each with its time and whether a lead read it. A file that does not read says why.
export function repliesHtml(root: string, id: string): string {
  try {
    const replies = readReplies(root, id);
    if (replies.length === 0) return '';
    const names = listImages(root, id);
    const items = replies.map((r) => {
      const read = r.used_at === undefined ? 'no' : 'yes';
      const state = r.used_at === undefined ? 'waiting for the lead' : 'read by the lead';
      const when = new Date(r.at).toISOString().slice(0, 16).replace('T', ' ');
      const own = names.filter((n) => n.startsWith(`reply-${r.at}-`));
      const shots = own.length > 0 ? `<p class="reply-images">${thumbsHtml(root, id, own)}</p>` : '';
      return `<li class="reply-item" data-read="${read}"><p class="reply-meta"><time>${when} UTC · ${state}</time></p>${shots}<p class="reply-text">${escapeHtml(r.text)}</p></li>`;
    });
    return `<section class="replies" aria-label="Replies"><h3 class="replies-title">Replies</h3><ol class="reply-list">${items.join('')}</ol></section>`;
  } catch (e) {
    return `<p class="none">The replies do not read: ${escapeHtml((e as Error).message)}</p>`;
  }
}

// The panel of one plan on the board. Reads only; a refused request says why as plain text.
export async function planPanel(home: string, repo: string | null, id: string | null): Promise<PanelReply> {
  if (repo === null || id === null) return refuse(400, 'the request names repo and id');
  if (!PLAN_ID.test(id)) return refuse(400, `invalid plan id: ${id}`);

  let repos: ReturnType<typeof readRepos>;
  try {
    repos = readRepos(home);
  } catch (e) {
    return refuse(404, `cannot read the repo list: ${(e as Error).message}`);
  }
  const listed = repos.find((r) => sameRepo(r.path, repo));
  if (listed === undefined) return refuse(404, `not on the repo list: ${repo}`);

  const view = await viewRepoAsync(listed, true);
  if (view.error !== null) return refuse(404, `cannot read: ${view.error}`);
  const plan = view.plans.find((p) => p.id === id);
  if (plan === undefined) return refuse(404, `not on the board: ${id}`);

  const root = listed.path;

  let branchText: string | null = null;
  try {
    branchText = await gitAsync(root, ['show', `${branchName(id)}:plans/${id}.md`]);
  } catch {
    branchText = null;
  }
  const rootPlan = join(root, 'plans', `${id}.md`);
  let text: string | null = null;
  let from: string | null = null;
  let isPlan = false;
  if (branchText !== null) {
    text = branchText;
    isPlan = true;
    from = `plans/${id}.md on ${branchName(id)}`;
  } else if (existsSync(rootPlan)) {
    text = readFileSync(rootPlan, 'utf8');
    isPlan = true;
    from = `plans/${id}.md`;
  } else if (existsSync(join(root, goalFile(id)))) {
    text = readFileSync(join(root, goalFile(id)), 'utf8');
    from = `plans/${id}.goal.txt: no plan yet`;
  }
  const checkpoints = isPlan && text !== null ? (loadPlan(text).plan?.checkpoints ?? []) : [];

  const parts: string[] = [];
  const num = numberOf(id);
  parts.push(`<h2 class="plan-title">${num === null ? '' : `<span class="plan-no">${num}</span> `}${escapeHtml(titleOf(root, id))}</h2>`);
  parts.push(
    `<p class="plan-meta"><span class="repo">${escapeHtml(root)}</span> <span class="id">${escapeHtml(id)}</span> <span class="lane">${escapeHtml(plan.state)}</span></p>`,
  );

  const open = plan.questions;
  const stop = open.find((q) => q.stop !== undefined)?.stop;
  const steps = stepChips(checkpoints, plan.state, stop);
  if (steps.length > 0) parts.push(`<p class="steps">${steps.join('')}</p>`);

  const tests = stop?.tests ?? [];
  if (tests.length > 0) {
    const boxes = tests.map((t) => {
      const error = t.error === '' ? '' : `<span>${escapeHtml(t.error)}</span>`;
      const where = t.where === '' ? '' : `<span>${escapeHtml(t.where)}</span>`;
      return `<div class="fail"><b>${escapeHtml(t.name)}</b>${error}${where}</div>`;
    });
    parts.push(`<div class="fails">${boxes.join('')}</div>`);
  }

  const s = summary(read(ledgerFile(root)), id);
  if (s.sessions + s.touches > 0) {
    parts.push(
      `<dl class="numbers">` +
        `<div class="num"><dt>tokens</dt><dd data-num="tokens">${s.tokens.toLocaleString('en-US')}</dd></div>` +
        `<div class="num"><dt title="${WALL_TITLE}">wall clock in sessions</dt><dd data-num="wall">${duration(s.wall_ms)}</dd></div>` +
        `<div class="num"><dt>human touches</dt><dd data-num="touches">${s.touches}</dd></div>` +
        `<div class="num"><dt>sessions</dt><dd data-num="sessions">${s.sessions}</dd></div>` +
        `</dl>`,
    );
  } else {
    parts.push('<p class="none">No numbers yet: the ledger has no line for this plan.</p>');
  }

  if (open.length > 0) {
    parts.push(
      `<dl class="questions" data-repo="${escapeHtml(root)}" data-id="${escapeHtml(id)}">${open.map((q) => questionHtml(q)).join('')}</dl>`,
    );
  }

  const stopped = open.some((q) => q.stop !== undefined || /^stopped(-\d+)?$/.test(q.id));
  const logPath = join(root, stopLogFile(id));
  if (stopped && existsSync(logPath)) {
    const log = readFileSync(logPath, 'utf8');
    parts.push(
      `<details class="log" data-keep="log"><summary>Full log</summary><p class="from">${escapeHtml(stopLogFile(id))}</p><pre class="log-text">${logText(log)}</pre></details>`,
    );
  }

  if (text === null || from === null) {
    parts.push('<p class="from">no plan and no goal file</p>');
    parts.push(goalImagesHtml(root, id));
    parts.push(repliesHtml(root, id));
    return { status: 200, body: parts.join('') };
  }
  const items = checkpoints.map((c) => {
    const status = escapeHtml(String(c.status));
    return `<li data-status="${status}"><span class="id">${escapeHtml(String(c.id))}</span> ${escapeHtml(String(c.title))} <span class="cp-state">${status}</span></li>`;
  });
  const list = items.length > 0 ? `<ol class="checkpoints">${items.join('')}</ol>` : '';
  parts.push(goalImagesHtml(root, id));
  parts.push(
    `<details class="plan-text" data-keep="plan"><summary>Show plan</summary><p class="from">${escapeHtml(from)}</p>${list}<div class="md">${markdownHtml(text)}</div></details>`,
  );
  parts.push(repliesHtml(root, id));
  return { status: 200, body: parts.join('') };
}
