// The board: the page one daemon serves on 127.0.0.1, with the plans of every repo on the list in three lanes.
import { existsSync, readFileSync } from 'node:fs';
import os from 'node:os';
import { basename, join } from 'node:path';
import { goalFile } from './align.ts';
import type { Question } from './align.ts';
import { endpointName, knock } from './endpoint.ts';
import { seatsData } from './boardseats.ts';
import type { SeatLine, SeatsView } from './boardseats.ts';
import { viewRepo, viewRepoAsync } from './overview.ts';
import type { RepoView } from './overview.ts';
import { loadPlan } from './plan.ts';
import { age, clock } from './readings.ts';
import type { Window as Usage } from './readings.ts';
import { readRepos, sameRepo } from './repos.ts';
import type { Repo } from './repos.ts';
import { markOf, markText } from './priority.ts';
import { KIND_LABEL, kindOf, whatLine } from './stop.ts';
import { branchName, git, gitAsync } from './tree.ts';

export type Lane = 'Needs answer' | 'Ready' | 'Building';
export const LANES: readonly Lane[] = ['Needs answer', 'Ready', 'Building'];
export interface Progress { done: number; total: number }
export interface Card { repo: string; id: string; state: Lane; title: string; note: string; questions: Question[]; progress: Progress | null; now: boolean; mark?: string }
export interface BoardRepo { path: string; name: string; problem: string | null }
export interface BoardData { builder: string | null; listError: string | null; repos: BoardRepo[]; cards: Card[]; seats?: SeatsView }

const CHIPS = 5;
// How long the board waits for the builder to give its line. A busy builder gives none in time, and the board keeps its last line.
const BOARD_KNOCK_MS = 300;
// The last line each home's builder gave, so a busy builder keeps its line on the board.
const lastLines = new Map<string, string>();
const TITLE_MAX = 80;
const BUILDER = /^(.+) (\S+) pid \d+$/;
const LANE_HEAD: Record<Lane, string> = { 'Needs answer': 'head-needs', Ready: 'head-ready', Building: 'head-building' };
const NO_WAIT = 'Nothing waits for you. The line runs.';
const NO_REPOS = 'no repos on the list: add one with selfwind repos add';

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// A bug's title is the sentence after `Bug: `, its first letter upper-cased. Other text is returned as it is.
function bugTitle(text: string): string {
  if (!text.startsWith('Bug: ')) return text;
  const rest = text.slice('Bug: '.length);
  return rest.charAt(0).toUpperCase() + rest.slice(1);
}

// The title of a plan: its `# ` line, else the start of its goal, else its id.
export function titleOf(root: string, id: string): string {
  const planPath = join(root, 'plans', `${id}.md`);
  if (existsSync(planPath)) {
    const line = readFileSync(planPath, 'utf8').split(/\r?\n/).find((l) => l.startsWith('# '));
    const title = line === undefined ? '' : bugTitle(line.slice(2).replace(/^Plan \S+: /, '').trim());
    if (title !== '') return title;
  }
  const goalPath = join(root, goalFile(id));
  if (existsSync(goalPath)) {
    let text = bugTitle(readFileSync(goalPath, 'utf8').replace(/\s+/g, ' ').trim());
    const cuts = [text.indexOf(': '), text.indexOf('. ')].filter((i) => i >= 0);
    if (cuts.length > 0) text = text.slice(0, Math.min(...cuts));
    if (text.length > TITLE_MAX) text = `${text.slice(0, TITLE_MAX - 1)}…`;
    if (text !== '') return text;
  }
  return id;
}

// The progress that a plan file gives: how many checkpoints are done, and how many there are.
export function progressFrom(text: string): Progress | null {
  try {
    const { plan, errors } = loadPlan(text);
    if (plan === null || errors.length > 0) return null;
    return { done: plan.checkpoints.filter((c) => c.status === 'done').length, total: plan.checkpoints.length };
  } catch {
    return null;
  }
}

// The checkpoints of the plan file on the plan's branch: how many are done, and how many there are.
export function progressOf(root: string, id: string): Progress | null {
  let text: string;
  try {
    text = git(root, ['show', `${branchName(id)}:plans/${id}.md`]);
  } catch {
    return null;
  }
  return progressFrom(text);
}

// The same progress, read without blocking the event loop.
export async function progressOfAsync(root: string, id: string): Promise<Progress | null> {
  let text: string;
  try {
    text = await gitAsync(root, ['show', `${branchName(id)}:plans/${id}.md`]);
  } catch {
    return null;
  }
  return progressFrom(text);
}

// One card per plan of a repo. A card is `now` when the builder's line names its repo and plan.
export function cardsOf(view: RepoView, builder: string | null, withProgress: boolean = true): Card[] {
  const m = builder === null ? null : BUILDER.exec(builder);
  return view.plans.map((p) => {
    const repo = view.repo.path;
    const now = m !== null && sameRepo(m[1], repo) && m[2] === p.id;
    const state: Lane = now && p.state === 'Ready' ? 'Building' : (p.state as Lane);
    return {
      repo,
      id: p.id,
      state,
      title: titleOf(repo, p.id),
      note: p.note,
      questions: p.questions,
      progress: withProgress && state === 'Building' ? progressOf(repo, p.id) : null,
      now,
      mark: markText(markOf(repo, p.id)),
    };
  });
}

// The builder's line as the board shows it: a line is kept under the home, an empty line is the line kept before, and nobody holds nothing.
function keepLine(home: string, line: string | null): string | null {
  if (line === null) {
    lastLines.delete(home);
    return null;
  }
  if (line !== '') {
    lastLines.set(home, line);
    return line;
  }
  return lastLines.get(home) ?? '';
}

// What the board shows, read from the home: the list, each repo, and the builder. It never knocks the daemon.
export async function boardData(home: string = os.homedir()): Promise<BoardData> {
  const now = Date.now();
  const knocking = knock(endpointName(home, 'worker'), BOARD_KNOCK_MS);
  let repos: Repo[];
  try {
    repos = readRepos(home);
  } catch (e) {
    const builder = keepLine(home, await knocking);
    return { builder, listError: (e as Error).message, repos: [], cards: [], seats: seatsData(home, [], now) };
  }
  const [line, views] = await Promise.all([knocking, Promise.all(repos.map((r) => viewRepoAsync(r)))]);
  const builder = keepLine(home, line);
  const boardRepos: BoardRepo[] = views.map((v) => {
    let problem: string | null = null;
    if (v.error !== null) problem = `cannot read: ${v.error}`;
    else if (v.branch !== v.repo.branch) problem = `on ${v.branch}, ships to ${v.repo.branch}: the daemon skips this repo`;
    return { path: v.repo.path, name: basename(v.repo.path), problem };
  });
  const cards = views.flatMap((v) => cardsOf(v, builder, false));
  await Promise.all(cards.map(async (c) => {
    if (c.state === 'Building') c.progress = await progressOfAsync(c.repo, c.id);
  }));
  return { builder, listError: null, repos: boardRepos, cards, seats: seatsData(home, repos.map((r) => r.path), now) };
}

// One window of a seat as the panel shows it, for the five-hour window: the same three cases as the week.
function fiveText(w: Usage | null, now: number): string {
  if (w === null) return '5h -';
  if (w.resetsAt <= now) return '5h reset since';
  return `5h ${Math.round(w.used * 100)}% (resets ${clock(w.resetsAt, now)})`;
}

// A seat's week as the row shows it, its thin bar, and the title of the row: the week, the five-hour window and the read age.
function seatParts(s: SeatLine, now: number): { week: string; bar: string; detail: string } {
  if (s.reading === null) return { week: 'not read yet', bar: '', detail: `${s.tokens.toLocaleString('en-US')} tokens by Selfwind in the last 5 h` };
  const r = s.reading;
  const five = fiveText(r.five_hour, now);
  const read = `read ${age(r.at, now)}`;
  const w = r.seven_day;
  if (w === null || w.resetsAt <= now) return { week: w === null ? 'week -' : 'week reset since', bar: '', detail: `${five} · ${read}` };
  const p = Math.round(w.used * 100);
  const fill = p > 80 ? 'fill-coral' : 'fill-sky';
  const bar = `<div class="bar bar-thin" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${p}"><span class="${fill}" style="width: ${Math.min(100, p)}%"></span></div>`;
  return { week: `week ${p}%`, bar, detail: `week resets ${clock(w.resetsAt, now)} · ${five} · ${read}` };
}

function seatRow(s: SeatLine, now: number): string {
  const name = escapeHtml(s.name);
  const { week, bar, detail } = seatParts(s, now);
  const limit = s.limitedUntil === null ? '' : `<p class="seat-limited">limited until ${clock(s.limitedUntil, now)}</p>`;
  return `<div class="seat" data-seat="${name}" title="${escapeHtml(detail)}"><p class="seat-line"><span class="seat-name">${name}</span><span class="seat-week">${week}</span></p>${bar}${limit}</div>`;
}

// The Seats panel: every seat of the seats file with how full its login is this week.
export function seatsHtml(view: SeatsView): string {
  const head = '<h2 class="seats-title">Seats</h2>';
  if (view.error !== null) return `<section class="seats" aria-label="Seats">${head}<p class="problem">cannot read the seats: ${escapeHtml(view.error)}</p></section>`;
  const rows = view.seats.map((s) => seatRow(s, view.now)).join('');
  const note = `<p class="seats-note">Logging a seat in from here comes later. The board keeps the seat's name, never its token.</p>`;
  return `<section class="seats" aria-label="Seats">${head}${rows}${note}</section>`;
}

function link(path: string, name: string, current: boolean): string {
  const href = escapeHtml(`/?repo=${encodeURIComponent(path)}`);
  return `<a href="${href}" title="${escapeHtml(path)}"${current ? ' aria-current="page"' : ''}>${escapeHtml(name)}</a>`;
}

// The answer controls of one open question: Follow advice, and Answer with its form.
export function answerControls(id: string): string {
  const q = escapeHtml(id);
  return `<dd class="answer" data-question="${q}"><button type="button" class="follow" data-act="follow">Follow advice</button> <button type="button" class="reply" data-act="open">Answer</button><form class="reply-form" hidden><textarea name="text" rows="3" aria-label="Your answer to ${q}"></textarea><button type="submit" class="send">Send</button> <button type="button" class="reply" data-act="cancel">Cancel</button></form><p class="refused" role="alert" hidden></p></dd>`;
}

// The mark of a card as the chip after its id: `bug, high` shows as `bug · high`. Nothing shows for no mark.
function markChip(mark: string | undefined): string {
  if (mark === undefined || mark === '') return '';
  return ` <span class="chip chip-bug">${escapeHtml(mark).replace(/, /g, ' · ')}</span>`;
}

// The number of a plan id as #n, without leading zeros: 0044-x gives #44. Null for an id without a leading number.
export function numberOf(id: string): string | null {
  const m = /^(\d+)-/.exec(id);
  return m === null ? null : `#${Number(m[1])}`;
}

// The kind badge of a card: the first open question of a known kind. Nothing for none.
function badgeHtml(card: Card): string {
  for (const q of card.questions) {
    const kind = kindOf(q);
    if (kind !== null) return ` <span class="badge">${KIND_LABEL[kind]}</span>`;
  }
  return '';
}

// A question's card part: its what line, with the first failing test's name in bold. The whole question is in the title when the line cuts it.
export function questionHtml(q: Question): string {
  let line = escapeHtml(whatLine(q));
  const first = q.stop?.tests[0];
  if (first !== undefined) {
    const name = escapeHtml(first.name);
    const at = line.indexOf(name);
    if (at >= 0) line = `${line.slice(0, at)}<b>${name}</b>${line.slice(at + name.length)}`;
  }
  const squeezed = q.question.replace(/\s+/g, ' ').trim();
  const title = q.stop === undefined && whatLine(q) !== squeezed ? ` title="${escapeHtml(q.question)}"` : '';
  return `<dt${title}>${line}</dt><dd><span class="rec">Advice:</span> ${escapeHtml(q.recommendation)}</dd>${answerControls(q.id)}`;
}

function cardHtml(card: Card, chip: number): string {
  const parts: string[] = [];
  const badge = card.state === 'Needs answer' ? badgeHtml(card) : '';
  parts.push(`<p class="meta"><span class="chip chip-${chip}">${escapeHtml(basename(card.repo))}</span> <span class="id" title="${escapeHtml(card.id)}">${escapeHtml(numberOf(card.id) ?? card.id)}</span>${badge}${markChip(card.mark)}</p>`);
  parts.push(`<h3 class="title">${escapeHtml(card.title)}</h3>`);
  if (card.note !== '') parts.push(`<p class="note">${escapeHtml(card.note)}</p>`);
  if (card.state === 'Needs answer') {
    parts.push(`<dl class="questions">${card.questions.map(questionHtml).join('')}</dl>`);
  }
  if (card.progress !== null) {
    const { done, total } = card.progress;
    const pct = total === 0 ? 0 : Math.round((done / total) * 100);
    parts.push(`<div class="bar" role="progressbar" aria-valuemin="0" aria-valuemax="${total}" aria-valuenow="${done}"><span style="width: ${pct}%"></span></div>`);
    parts.push(`<p class="progress">${done} of ${total} checkpoints done</p>`);
  }
  if (card.now) parts.push('<p class="progress">on the line now</p>');
  return `<article class="card" data-repo="${escapeHtml(card.repo)}" data-id="${escapeHtml(card.id)}" data-state="${escapeHtml(card.state)}" tabindex="0">${parts.join('')}</article>`;
}

// The HTML fragment the page shows. A filter that names a listed repo shows only that repo.
export function boardHtml(data: BoardData, filter: string | null): string {
  const chosen = filter === null ? undefined : data.repos.find((r) => r.path === filter);
  const repos = chosen === undefined ? data.repos : [chosen];
  const cards = chosen === undefined ? data.cards : data.cards.filter((c) => c.repo === chosen.path);
  const index = (path: string): number => Math.max(0, data.repos.findIndex((r) => r.path === path));

  const out: string[] = [];
  out.push(`<p data-pill hidden>daemon running · build ${data.builder === null ? '0/1' : '1/1'}</p>`);
  const links = [`<a href="/"${chosen === undefined ? ' aria-current="page"' : ''}>All repos</a>`];
  for (const r of data.repos) links.push(link(r.path, r.name, chosen !== undefined && r.path === chosen.path));
  out.push(`<nav class="repos" aria-label="Repos">${links.join('')}</nav>`);

  if (data.listError !== null) out.push(`<p class="problem">cannot read the repo list: ${escapeHtml(data.listError)}</p>`);
  else if (data.repos.length === 0) out.push(`<p class="problem">${NO_REPOS}</p>`);
  for (const r of repos) {
    if (r.problem !== null) out.push(`<p class="problem">${escapeHtml(r.name)}: ${escapeHtml(r.problem)}</p>`);
  }

  const lanes = LANES.map((lane) => {
    const shown = cards.filter((c) => c.state === lane);
    const body = shown.map((c) => cardHtml(c, index(c.repo) % CHIPS)).join('');
    const empty = lane === 'Needs answer' && shown.length === 0 ? `<p class="empty">${NO_WAIT}</p>` : '';
    const label = lane === 'Building' ? '1 at a time · ' : '';
    return `<section class="lane" data-lane="${lane}"><h2 class="head ${LANE_HEAD[lane]}"><span>${lane}</span> <span class="count">${label}${shown.length}</span></h2>${body}${empty}</section>`;
  });
  out.push(`<div class="lanes">${lanes.join('')}</div>`);
  if (data.seats !== undefined) out.push(seatsHtml(data.seats));
  return out.join('');
}

const CSS = [
  ':root { --ground: #1D1A3A; --card: #2C2856; --text: #FFF8EE; --muted: #CFC8E8; --coral: #FF8A65; --sky: #7FD8FF; --yellow: #FFD166; --green: #7BE495; }',
  'body { margin: 0; background: var(--ground); color: var(--text); font-family: \'Rubik\', system-ui, sans-serif; padding: 28px max(16px, 3vw) 48px; }',
  '.wrap { max-width: 1320px; margin: 0 auto; display: flex; flex-direction: column; gap: 24px; }',
  '.brand { font-size: 38px; font-weight: 800; letter-spacing: -0.02em; margin: 0; }',
  '.top { display: flex; align-items: center; justify-content: space-between; gap: 16px; flex-wrap: wrap; }',
  '.top-side { display: flex; gap: 10px; flex-wrap: wrap; align-items: center; }',
  '.pill { font-family: \'IBM Plex Mono\', ui-monospace, Consolas, monospace; font-size: 12px; background: var(--card); border: 3px solid var(--text); border-radius: 10px; padding: 8px 12px; display: flex; gap: 8px; align-items: center; }',
  '.pill[data-off] .dot { background: var(--coral); }',
  '.new-goal { font-family: \'Rubik\', system-ui, sans-serif; font-weight: 800; font-size: 13px; background: var(--yellow); color: var(--ground); border: 3px solid var(--text); border-radius: 10px; padding: 9px 14px; min-height: 40px; cursor: pointer; box-shadow: 4px 4px 0 var(--coral); }',
  '.dot { width: 10px; height: 10px; border-radius: 50%; background: var(--green); display: inline-block; }',
  '.repos { display: flex; flex-wrap: wrap; gap: 8px; }',
  '.repos a { font-family: \'IBM Plex Mono\', ui-monospace, Consolas, monospace; font-size: 13px; font-weight: 600; color: var(--text); background: transparent; border: 3px solid var(--text); border-radius: 999px; padding: 7px 14px; text-decoration: none; }',
  '.repos a[aria-current="page"] { background: var(--text); color: var(--ground); }',
  '.problem { color: var(--muted); font-size: 14px; margin: 0; }',
  '.lanes { display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 22px; align-items: start; }',
  '.lane { display: flex; flex-direction: column; gap: 16px; min-width: 0; }',
  '.head { display: flex; align-items: center; gap: 8px; justify-content: space-between; border: 3px solid var(--text); border-radius: 10px; padding: 10px 14px; margin: 0; font-size: 15px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.06em; }',
  '.head-needs { background: var(--coral); color: var(--ground); }',
  '.head-ready { background: var(--card); }',
  '.head-building { background: var(--sky); color: var(--ground); }',
  '.count { font-family: \'IBM Plex Mono\', ui-monospace, Consolas, monospace; font-size: 12px; font-weight: 600; }',
  '.card { background: var(--card); border: 3px solid var(--text); border-radius: 10px; padding: 14px; display: flex; flex-direction: column; gap: 8px; box-shadow: 5px 5px 0 #0E0C24; cursor: pointer; }',
  '.card[data-state="Needs answer"] { box-shadow: 5px 5px 0 var(--coral); }',
  '.card[data-state="Building"] { box-shadow: 5px 5px 0 var(--sky); }',
  '.card[aria-current="true"] { border-color: var(--yellow); }',
  '.view { display: flex; flex-wrap: wrap; gap: 24px 22px; align-items: stretch; }',
  '#board { display: contents; }',
  '#board > * { flex: 1 1 100%; min-width: 0; }',
  '#board > .seats { flex: 1 1 300px; order: 2; }',
  '.plan { flex: 999 1 520px; order: 1; min-width: 0; background: var(--card); border: 3px solid var(--text); border-radius: 12px; padding: 18px; box-shadow: 6px 6px 0 #0E0C24; display: flex; flex-direction: column; gap: 12px; max-height: 80vh; overflow-y: auto; overflow-wrap: anywhere; }',
  '.plan-title { font-size: 20px; font-weight: 800; margin: 0; }',
  '.plan-meta { font-family: \'IBM Plex Mono\', ui-monospace, Consolas, monospace; font-size: 11px; color: var(--muted); margin: 0; }',
  '.plan-label { font-family: \'IBM Plex Mono\', ui-monospace, Consolas, monospace; font-size: 11px; color: var(--muted); margin: 0; }',
  '#plan-close { align-self: flex-start; }',
  '#plan-body { display: flex; flex-direction: column; gap: 12px; }',
  '.numbers { display: grid; grid-template-columns: repeat(auto-fit, minmax(110px, 1fr)); gap: 10px; margin: 0; }',
  '.num { border: 3px solid var(--text); border-radius: 10px; padding: 10px; display: flex; flex-direction: column; gap: 2px; }',
  '.num dt { font-size: 11px; color: var(--muted); text-transform: uppercase; letter-spacing: 0.06em; }',
  '.num dd { font-family: \'IBM Plex Mono\', ui-monospace, Consolas, monospace; font-size: 18px; font-weight: 600; color: var(--text); margin: 0; }',
  '.none, .from { color: var(--muted); font-size: 13px; margin: 0; }',
  '.checkpoints { margin: 0; padding-left: 20px; }',
  '.cp-state { font-family: \'IBM Plex Mono\', ui-monospace, Consolas, monospace; font-size: 12px; }',
  '.checkpoints li[data-status="done"] .cp-state { color: var(--green); }',
  '.md { font-size: 14px; }',
  '.md code { font-family: \'IBM Plex Mono\', ui-monospace, Consolas, monospace; }',
  '.md pre { background: var(--ground); border: 3px solid var(--text); border-radius: 10px; padding: 8px; font-family: \'IBM Plex Mono\', ui-monospace, Consolas, monospace; font-size: 12px; white-space: pre; overflow: auto; max-height: 16em; }',
  '.steps { display: flex; flex-wrap: wrap; gap: 6px; margin: 0; }',
  '.step { font-family: \'IBM Plex Mono\', ui-monospace, Consolas, monospace; font-size: 11px; border-radius: 6px; padding: 2px 7px; background: var(--ground); border: 2px solid var(--muted); color: var(--muted); }',
  '.step[data-step="done"] { border-color: var(--green); color: var(--green); }',
  '.step[data-step="red"] { border-color: var(--coral); color: var(--coral); }',
  '.fails { display: flex; flex-direction: column; gap: 8px; }',
  '.fail { background: var(--ground); border: 2px solid var(--coral); border-radius: 8px; padding: 10px 12px; display: flex; flex-direction: column; gap: 4px; }',
  '.fail b { font-size: 13px; }',
  '.fail span { font-family: \'IBM Plex Mono\', ui-monospace, Consolas, monospace; font-size: 12px; color: var(--muted); }',
  'details > summary { list-style: none; cursor: pointer; color: var(--sky); font-weight: 600; text-decoration: underline; padding: 8px 4px; }',
  '.log-text { background: var(--ground); border: 3px solid var(--text); border-radius: 10px; padding: 8px; font-family: \'IBM Plex Mono\', ui-monospace, Consolas, monospace; font-size: 12px; white-space: pre; overflow: auto; max-height: 24em; }',
  '.chip { font-family: \'IBM Plex Mono\', ui-monospace, Consolas, monospace; font-size: 11px; font-weight: 600; color: var(--ground); border-radius: 6px; padding: 2px 7px; }',
  '.chip-0 { background: #FFD166; }',
  '.chip-1 { background: #B9A8FF; }',
  '.chip-2 { background: #7BE495; }',
  '.chip-3 { background: #7FD8FF; }',
  '.chip-4 { background: #FF8A65; }',
  '.chip-bug { background: var(--coral); }',
  '.id { font-family: \'IBM Plex Mono\', ui-monospace, Consolas, monospace; font-size: 11px; color: var(--muted); }',
  '.meta { display: flex; flex-wrap: wrap; gap: 6px 8px; align-items: center; margin: 0; }',
  '.meta .id { font-size: 12px; }',
  '.badge { font-family: \'IBM Plex Mono\', ui-monospace, Consolas, monospace; font-size: 11px; font-weight: 600; color: var(--coral); border: 2px solid var(--coral); border-radius: 999px; padding: 1px 8px; margin-left: auto; }',
  '.title { font-size: 16px; font-weight: 800; line-height: 1.2; margin: 0; }',
  '.note { font-family: \'IBM Plex Mono\', ui-monospace, Consolas, monospace; font-size: 12px; color: var(--muted); margin: 0; }',
  'dt { font-size: 14px; line-height: 1.4; }',
  'dd { font-size: 13px; line-height: 1.4; color: var(--muted); margin: 0; }',
  '.rec { color: var(--yellow); font-weight: 600; }',
  '.questions dt { font-size: 13px; line-height: 1.45; color: var(--muted); }',
  '.questions dt b { color: var(--text); font-weight: 600; }',
  '.bar { height: 12px; border: 3px solid var(--text); border-radius: 999px; background: var(--ground); overflow: hidden; }',
  '.bar-thin { height: 10px; border-width: 2px; }',
  '.bar span { display: block; height: 100%; background: var(--sky); }',
  '.seats { background: var(--card); border: 3px solid var(--text); border-radius: 12px; box-shadow: 6px 6px 0 #0E0C24; padding: 18px; display: flex; flex-direction: column; gap: 12px; }',
  '.seats-title { font-size: 18px; font-weight: 800; margin: 0; }',
  '.seat { display: flex; flex-direction: column; gap: 5px; }',
  '.seat-line { display: flex; justify-content: space-between; gap: 8px; font-family: \'IBM Plex Mono\', ui-monospace, Consolas, monospace; font-size: 12px; margin: 0; }',
  '.seat-week { color: var(--muted); }',
  '.seats-note { font-size: 12px; color: var(--muted); line-height: 1.4; margin: 0; }',
  '.seat-limited { color: var(--coral); font-weight: 600; font-size: 13px; margin: 0; }',
  '.bar span.fill-sky { background: var(--sky); }',
  '.bar span.fill-coral { background: var(--coral); }',
  '.progress { font-family: \'IBM Plex Mono\', ui-monospace, Consolas, monospace; font-size: 12px; margin: 0; }',
  '.empty { border: 3px dashed var(--muted); border-radius: 10px; padding: 18px; color: var(--muted); font-size: 14px; margin: 0; }',
  '.answer { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }',
  '.answer form { display: flex; flex-direction: column; gap: 8px; width: 100%; }',
  '.follow, .send { font-family: \'Rubik\', system-ui, sans-serif; font-weight: 800; font-size: 13px; background: var(--yellow); color: var(--ground); border: 3px solid var(--text); border-radius: 10px; padding: 9px 14px; min-height: 40px; cursor: pointer; }',
  '.reply { font-family: \'Rubik\', system-ui, sans-serif; font-weight: 600; font-size: 13px; background: transparent; color: var(--text); border: 3px solid var(--text); border-radius: 10px; padding: 9px 14px; min-height: 40px; cursor: pointer; }',
  'textarea { width: 100%; box-sizing: border-box; background: var(--ground); color: var(--text); border: 3px solid var(--text); border-radius: 10px; padding: 8px; font: inherit; }',
  'button:disabled { opacity: 0.5; cursor: default; }',
  '.refused { color: var(--coral); font-weight: 600; margin: 0; }',
  '.intake { background: var(--card); border: 3px solid var(--text); border-radius: 12px; padding: 18px; box-shadow: 6px 6px 0 var(--yellow); display: flex; flex-direction: column; gap: 12px; }',
  '.panel-title { font-size: 18px; font-weight: 800; margin: 0; }',
  '.hint { font-size: 13px; color: var(--muted); }',
  '#intake textarea { font-size: 15px; padding: 10px; resize: vertical; }',
  '.direction { font-family: \'Rubik\', system-ui, sans-serif; font-size: 14px; line-height: 1.5; color: var(--muted); white-space: pre-line; max-width: 72ch; margin: 0; }',
  '.intake-idea { font-size: 18px; font-weight: 800; line-height: 1.25; margin: 0; }',
  '.intake .chip { align-self: flex-start; }',
  '.said { background: var(--card); border: 3px solid var(--green); border-radius: 10px; padding: 12px 18px; font-family: \'IBM Plex Mono\', ui-monospace, Consolas, monospace; white-space: pre-line; box-shadow: 5px 5px 0 #0E0C24; margin: 0; }',
  '.offline { background: var(--coral); color: var(--ground); border: 3px solid var(--text); border-radius: 10px; padding: 12px 18px; font-weight: 800; box-shadow: 5px 5px 0 #0E0C24; margin: 0; }',
  '[hidden] { display: none !important; }',
  'a { color: var(--sky); }',
  ':focus-visible { outline: 3px solid var(--yellow); outline-offset: 2px; }',
].join('\n');

const SCRIPT = [
  "var board = document.getElementById('board');",
  "var offline = document.getElementById('offline');",
  "var said = document.getElementById('said');",
  "var panel = document.getElementById('plan');",
  "var planBody = document.getElementById('plan-body');",
  "var newGoal = document.getElementById('new-goal');",
  "var pill = document.getElementById('pill');",
  "var pillText = document.getElementById('pill-text');",
  "var planClose = document.getElementById('plan-close');",
  "var PICK = 'Pick a card to see its plan here.';",
  "var intakeSection = document.getElementById('intake');",
  "var intakeForm = document.getElementById('intake-form');",
  "var intakeSelect = intakeForm.querySelector('select');",
  "var intakeIdea = intakeForm.querySelector('textarea');",
  "var intakeRefused = intakeForm.querySelector('.refused');",
  "var intakeCancel = document.getElementById('intake-cancel');",
  "var intakeList = document.getElementById('intake-list');",
  'var repoList = [];',
  'var shownCount = 0;',
  'var correcting = null;',
  'var heldIntakes = null;',
  'var chosen = null;',
  'var pick = null;',
  "var token = document.querySelector('meta[name=\"selfwind-token\"]').getAttribute('content');",
  'var held = null;',
  "var events = new EventSource('/events' + location.search);",
  'events.onmessage = function (e) {',
  '  offline.hidden = true;',
  "  if (board.querySelector('form:not([hidden])')) held = e.data;",
  '  else paint(e.data);',
  '};',
  "events.onerror = function () { offline.hidden = false; pillText.textContent = 'daemon not reachable'; pill.setAttribute('data-off', ''); };",
  'function showHeld() {',
  '  if (held !== null) { paint(held); held = null; }',
  '}',
  'function paint(html) {',
  '  board.innerHTML = html;',
  '  showPill();',
  '  mark();',
  '}',
  'function showPill() {',
  "  var p = board.querySelector('[data-pill]');",
  '  if (p === null) return;',
  '  pillText.textContent = p.textContent;',
  "  pill.removeAttribute('data-off');",
  '}',
  'function mark() {',
  '  if (pick === null) return;',
  "  var cards = board.querySelectorAll('article.card');",
  '  for (var i = 0; i < cards.length; i++) {',
  '    var c = cards[i];',
  "    if (c.getAttribute('data-repo') === pick.repo && c.getAttribute('data-id') === pick.id) {",
  "      if (chosen !== null) chosen.removeAttribute('aria-current');",
  "      c.setAttribute('aria-current', 'true');",
  '      chosen = c;',
  '      load();',
  '      return;',
  '    }',
  '  }',
  '  closePanel();',
  '}',
  'function select(card) {',
  "  if (chosen !== null) chosen.removeAttribute('aria-current');",
  "  card.setAttribute('aria-current', 'true');",
  '  chosen = card;',
  "  pick = { repo: card.getAttribute('data-repo'), id: card.getAttribute('data-id') };",
  '  planClose.hidden = false;',
  "  planBody.textContent = 'Loading the plan…';",
  '  load(true);',
  '}',
  'function keyOf(p) { return p.repo + "\\n" + p.id; }',
  'function openedKeep() {',
  '  var keep = [];',
  "  var ds = planBody.querySelectorAll('details[data-keep]');",
  '  for (var i = 0; i < ds.length; i++) if (ds[i].open) keep.push(ds[i].getAttribute(\'data-keep\'));',
  '  return keep;',
  '}',
  'function restoreKeep(keep) {',
  "  var ds = planBody.querySelectorAll('details[data-keep]');",
  '  for (var i = 0; i < ds.length; i++) if (keep.indexOf(ds[i].getAttribute(\'data-keep\')) >= 0) ds[i].open = true;',
  '}',
  'var shownKey = null;',
  'function load(force) {',
  '  var asked = pick;',
  "  if (force !== true && planBody.querySelector('form:not([hidden])') !== null) return;",
  "  fetch('/plan?repo=' + encodeURIComponent(asked.repo) + '&id=' + encodeURIComponent(asked.id))",
  '    .then(function (r) {',
  '      return r.text().then(function (text) {',
  '        if (pick !== asked) return;',
  '        if (r.ok) {',
  '          var keep = shownKey === keyOf(asked) ? openedKeep() : [];',
  '          planBody.innerHTML = text;',
  '          shownKey = keyOf(asked);',
  '          restoreKeep(keep);',
  '        } else {',
  '          shownKey = null;',
  '          planBody.textContent = text;',
  '        }',
  '      });',
  '    })',
  '    .then(null, function () {',
  "      if (pick === asked) planBody.textContent = 'The board cannot reach the daemon.';",
  '    });',
  '}',
  'function closePanel() {',
  "  if (chosen !== null) chosen.removeAttribute('aria-current');",
  '  chosen = null;',
  '  pick = null;',
  '  shownKey = null;',
  '  planClose.hidden = true;',
  '  planBody.textContent = PICK;',
  '}',
  'function setButtons(dd, on) {',
  "  var buttons = dd.querySelectorAll('button');",
  '  for (var i = 0; i < buttons.length; i++) buttons[i].disabled = !on;',
  '}',
  'function postJson(path, body) {',
  "  return fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Selfwind-Token': token }, body: JSON.stringify(body) })",
  '    .then(function (r) { return r.json(); });',
  '}',
  'function post(dd, card, extra, fromPanel) {',
  "  var body = { repo: card.getAttribute('data-repo'), plan: card.getAttribute('data-id'), question: dd.getAttribute('data-question') };",
  '  for (var k in extra) body[k] = extra[k];',
  "  var form = dd.querySelector('form');",
  "  var refused = dd.querySelector('.refused');",
  '  refused.hidden = true;',
  '  setButtons(dd, false);',
  "  postJson('/answer', body)",
  '    .then(function (reply) {',
  '      if (reply.ok) {',
  "        said.textContent = [reply.said].concat(reply.steps).join('\\n');",
  '        said.hidden = false;',
  '        form.hidden = true;',
  '        if (fromPanel === true) load(true);',
  '        else showHeld();',
  '      } else {',
  '        refused.textContent = reply.reason;',
  '        refused.hidden = false;',
  '        setButtons(dd, true);',
  '      }',
  '    }, function () {',
  "      refused.textContent = 'The board cannot reach the daemon.';",
  '      refused.hidden = false;',
  '      setButtons(dd, true);',
  '    });',
  '}',
  '// A button of an answer: Follow advice, Answer, Cancel. False when the click was not on one.',
  'function answerClick(e, fromPanel) {',
  "  var btn = e.target.closest('button[data-act]');",
  '  if (btn === null) return false;',
  "  var act = btn.getAttribute('data-act');",
  "  var dd = e.target.closest('[data-question]');",
  "  var card = e.target.closest('[data-repo]');",
  "  if (act === 'follow') post(dd, card, { accept: true }, fromPanel);",
  "  else if (act === 'open') { dd.querySelector('form').hidden = false; dd.querySelector('textarea').focus(); }",
  "  else if (act === 'cancel') { dd.querySelector('form').hidden = true; dd.querySelector('textarea').value = ''; if (!fromPanel) showHeld(); }",
  '  return true;',
  '}',
  '// The form of an answer sent: its text goes with the question.',
  'function answerSubmit(e, fromPanel) {',
  '  e.preventDefault();',
  "  var dd = e.target.closest('[data-question]');",
  "  var card = e.target.closest('[data-repo]');",
  "  post(dd, card, { text: dd.querySelector('textarea').value }, fromPanel);",
  '}',
  "board.addEventListener('click', function (e) {",
  '  if (answerClick(e, false)) return;',
  "  var hit = e.target.closest('article.card');",
  "  if (e.target.closest('[data-question]') === null && hit !== null) select(hit);",
  '});',
  "board.addEventListener('submit', function (e) { answerSubmit(e, false); });",
  "board.addEventListener('keydown', function (e) {",
  "  if (e.key === 'Enter' && e.target.closest('article.card') === e.target) {",
  '    e.preventDefault();',
  '    select(e.target);',
  '  }',
  '});',
  "panel.addEventListener('click', function (e) {",
  "  if (e.target.closest('button[data-act=\"close\"]') !== null) closePanel();",
  '  else answerClick(e, true);',
  '});',
  "panel.addEventListener('submit', function (e) { answerSubmit(e, true); });",
  'function el(tag, cls, text) {',
  '  var node = document.createElement(tag);',
  '  if (cls) node.className = cls;',
  '  if (text !== undefined) node.textContent = text;',
  '  return node;',
  '}',
  'function button(label, cls, onClick) {',
  "  var b = el('button', cls, label);",
  "  b.setAttribute('type', 'button');",
  "  b.addEventListener('click', onClick);",
  '  return b;',
  '}',
  "function plain(v) { return v === null || v === undefined ? '' : String(v); }",
  'function nameOf(path) {',
  '  for (var i = 0; i < repoList.length; i++) if (repoList[i].path === path) return repoList[i].name;',
  '  return path;',
  '}',
  'function fillRepos(repos) {',
  "  intakeSelect.textContent = '';",
  '  for (var i = 0; i < repos.length; i++) {',
  "    var option = el('option', '', repos[i].name);",
  '    option.value = repos[i].path;',
  '    intakeSelect.appendChild(option);',
  '  }',
  '}',
  'function showSection() {',
  '  intakeSection.hidden = intakeForm.hidden && shownCount === 0;',
  '}',
  'function intakeAct(path, body, refused, done) {',
  '  refused.hidden = true;',
  '  postJson(path, body).then(function (reply) {',
  '    if (reply.ok !== true) {',
  '      refused.textContent = reply.reason;',
  '      refused.hidden = false;',
  '      return;',
  '    }',
  '    if (done !== null) done();',
  '    listIntakes();',
  '  }, function () {',
  "    refused.textContent = 'The board cannot reach the daemon.';",
  '    refused.hidden = false;',
  '  });',
  '}',
  'function recordOf(rec) {',
  "  var box = el('div', 'intake');",
  "  box.setAttribute('data-intake', rec.id);",
  "  var refused = el('p', 'refused');",
  "  refused.setAttribute('role', 'alert');",
  '  refused.hidden = true;',
  "  box.appendChild(el('span', 'chip chip-0', nameOf(rec.repo)));",
  "  box.appendChild(el('p', 'intake-idea', plain(rec.idea)));",
  "  if (rec.state === 'running') {",
  "    box.appendChild(el('p', 'progress', 'The intake reads the repo. This takes minutes; you can close the page and come back.'));",
  '  }',
  "  if (rec.state === 'waiting') {",
  "    var pre = el('pre', 'direction');",
  '    pre.textContent = plain(rec.direction);',
  '    box.appendChild(pre);',
  "    if (rec.error !== null) box.appendChild(el('p', 'refused', plain(rec.error)));",
  "    var correct = el('div', 'correct');",
  '    correct.hidden = true;',
  "    var area = el('textarea');",
  "    area.setAttribute('aria-label', 'Your correction');",
  '    correct.appendChild(area);',
  "    correct.appendChild(button('Send', 'send', function () {",
  "      intakeAct('/intake/yes', { id: rec.id, correction: area.value }, refused, function () {",
  '        correcting = null;',
  '        correct.hidden = true;',
  "        area.value = '';",
  '      });',
  '    }));',
  "    correct.appendChild(button('Cancel', 'reply', function () {",
  '      correct.hidden = true;',
  "      area.value = '';",
  '      correcting = null;',
  '      if (heldIntakes !== null) drawIntakes(heldIntakes);',
  '    }));',
  "    box.appendChild(button('Yes, start it', 'follow', function () { intakeAct('/intake/yes', { id: rec.id }, refused, null); }));",
  "    box.appendChild(button('Correct it', 'reply', function () {",
  '      correct.hidden = false;',
  '      correcting = rec.id;',
  '      area.focus();',
  '    }));',
  "    box.appendChild(button('Cancel', 'reply', function () { intakeAct('/intake/cancel', { id: rec.id }, refused, null); }));",
  '    box.appendChild(correct);',
  '  }',
  "  if (rec.state === 'writing') box.appendChild(el('p', 'progress', 'Writing the goals…'));",
  "  if (rec.state === 'started') {",
  "    box.appendChild(el('p', 'progress', 'Started ' + rec.plans.join(', ') + ': the new cards are in Ready.'));",
  "    box.appendChild(button('Dismiss', 'reply', function () { intakeAct('/intake/cancel', { id: rec.id }, refused, null); }));",
  '  }',
  "  if (rec.state === 'failed') {",
  "    box.appendChild(el('p', 'refused', plain(rec.error)));",
  "    box.appendChild(button('Dismiss', 'reply', function () { intakeAct('/intake/cancel', { id: rec.id }, refused, null); }));",
  '  }',
  '  box.appendChild(refused);',
  '  return box;',
  '}',
  'function drawIntakes(list) {',
  '  if (correcting !== null) {',
  '    heldIntakes = list;',
  '    return;',
  '  }',
  '  heldIntakes = null;',
  "  intakeList.textContent = '';",
  '  shownCount = list.length;',
  '  for (var i = 0; i < list.length; i++) intakeList.appendChild(recordOf(list[i]));',
  '  showSection();',
  '}',
  'function listIntakes() {',
  "  return postJson('/intake/list', {}).then(function (reply) {",
  '    if (reply.ok !== true) return;',
  '    repoList = reply.repos;',
  '    if (intakeForm.hidden) fillRepos(reply.repos);',
  '    drawIntakes(reply.intakes);',
  '  });',
  '}',
  'function intakes() {',
  '  listIntakes().then(later, later);',
  '}',
  'function later() {',
  '  setTimeout(intakes, 5000);',
  '}',
  "newGoal.addEventListener('click', function () {",
  '  intakeForm.hidden = false;',
  '  intakeSection.hidden = false;',
  '});',
  "intakeCancel.addEventListener('click', function () {",
  '  intakeForm.hidden = true;',
  "  intakeIdea.value = '';",
  '  intakeRefused.hidden = true;',
  '  showSection();',
  '});',
  "intakeForm.addEventListener('submit', function (e) {",
  '  e.preventDefault();',
  '  intakeRefused.hidden = true;',
  "  postJson('/intake/new', { repo: intakeSelect.value, idea: intakeIdea.value }).then(function (reply) {",
  '    if (reply.ok !== true) {',
  '      intakeRefused.textContent = reply.reason;',
  '      intakeRefused.hidden = false;',
  '      return;',
  '    }',
  '    intakeForm.hidden = true;',
  "    intakeIdea.value = '';",
  '    intakeRefused.hidden = true;',
  '    showSection();',
  '    intakes();',
  '  }, function () {',
  "    intakeRefused.textContent = 'The board cannot reach the daemon.';",
  '    intakeRefused.hidden = false;',
  '  });',
  '});',
  'setInterval(function () {',
  '  if (pick !== null) load();',
  '}, 10000);',
  'intakes();',
].join('\n');

// The whole page: one document with the look, the banner and the script that listens for pushes and posts answers.
export function pageHtml(token: string): string {
  return [
    '<!doctype html>',
    '<html lang="en">',
    '<head>',
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    `<meta name="selfwind-token" content="${escapeHtml(token)}">`,
    '<title>Selfwind board</title>',
    '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Rubik:wght@500;600;800&family=IBM+Plex+Mono:wght@500;600&display=swap">',
    '<style>',
    CSS,
    '</style>',
    '</head>',
    '<body>',
    '<div class="wrap">',
    '<header class="top">',
    '<h1 class="brand">selfwind</h1>',
    '<div class="top-side"><span id="pill" class="pill"><span class="dot"></span><span id="pill-text">daemon running</span></span><button type="button" id="new-goal" class="new-goal">+ New goal</button></div>',
    '</header>',
    '<p id="offline" class="offline" role="alert" hidden>The board cannot reach the daemon. It shows what it last got and comes back by itself when the daemon runs again.</p>',
    '<div id="said" class="said" role="status" hidden></div>',
    '<section id="intake" class="intake" aria-label="New goal" hidden>',
    '<form id="intake-form" hidden><h2 class="panel-title">New goal</h2><label class="hint" for="intake-idea">Your idea or the bug, in a few words.</label>',
    '<select name="repo" aria-label="Repo"></select>',
    '<textarea id="intake-idea" name="idea" rows="4"></textarea>',
    '<button type="submit" class="send">Show the direction</button> <button type="button" id="intake-cancel" class="reply">Cancel</button>',
    '<p class="refused" role="alert" hidden></p>',
    '</form>',
    '<div id="intake-list"></div>',
    '</section>',
    '<div class="view">',
    '<main id="board"><p class="empty">Loading the board…</p></main>',
    '<aside id="plan" class="plan" aria-label="Plan"><p class="plan-label">Selected plan</p><button type="button" id="plan-close" class="reply" data-act="close" hidden>Close</button><div id="plan-body">Pick a card to see its plan here.</div></aside>',
    '</div>',
    '</div>',
    '<script>',
    SCRIPT,
    '</script>',
    '</body>',
    '</html>',
  ].join('\n');
}
