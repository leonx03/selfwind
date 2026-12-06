// The board: the page one daemon serves on 127.0.0.1, with the plans of every repo on the list in three lanes.
import { existsSync, readFileSync } from 'node:fs';
import os from 'node:os';
import { basename, join } from 'node:path';
import { goalFile } from './align.ts';
import type { Question } from './align.ts';
import { endpointName, knock } from './endpoint.ts';
import { seatsData } from './boardseats.ts';
import type { SeatLine, SeatsView } from './boardseats.ts';
import { CANVAS_PLAN, canvasBehind, canvasQuestion, canvasTitle } from './canvas.ts';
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
import { LANGUAGE_SCRIPT, NATIVE, wordsFor } from './boardwords.ts';
import type { Language } from './boardwords.ts';

export type Lane = 'Needs answer' | 'Ready' | 'Building';
export const LANES: readonly Lane[] = ['Needs answer', 'Ready', 'Building'];
export interface Progress { done: number; total: number }
export interface Card { repo: string; id: string; state: Lane; title: string; note: string; questions: Question[]; progress: Progress | null; now: boolean; mark?: string }
export interface BoardRepo { path: string; name: string; problem: string | null }
export interface BoardData { builder: string | null; listError: string | null; repos: BoardRepo[]; cards: Card[]; seats?: SeatsView }

const CHIPS = 5;
// How long the board waits for the builder to give its line. A busy builder gives none in time, and the board keeps its last line.
const BOARD_KNOCK_MS = 500;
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

// What the board shows, read from the home: the list, each repo, and the builder. It never knocks the daemon. `knockMs` is how long it waits for the builder's line.
export async function boardData(home: string = os.homedir(), knockMs: number = BOARD_KNOCK_MS): Promise<BoardData> {
  const now = Date.now();
  const knocking = knock(endpointName(home, 'worker'), knockMs);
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
  const behind = await Promise.all(views.map((v) => (v.error === null && v.branch === v.repo.branch ? canvasBehind(v.repo.path, v.repo.branch) : null)));
  views.forEach((v, i) => {
    const b = behind[i];
    if (b === null) return;
    cards.push({ repo: v.repo.path, id: CANVAS_PLAN, state: 'Needs answer', title: canvasTitle(b), note: b.link, questions: [canvasQuestion(b)], progress: null, now: false });
  });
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
  parts.push(`<p class="meta"><span class="chip chip-${chip}">${escapeHtml(basename(card.repo))}</span>${badge}${markChip(card.mark)}</p>`);
  const num = numberOf(card.id);
  parts.push(`<h3 class="title">${num === null ? '' : `<span class="plan-no">${num}</span> `}${escapeHtml(card.title)}</h3>`);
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
  out.push(`<div class="tabs"><nav class="repos" aria-label="Repos">${links.join('')}</nav><a href="#attach" class="add-repo" role="button" data-act="attach">+ Add repo</a></div>`);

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
  '.lang { display: flex; gap: 6px; margin-left: auto; }',
  ".lang button { font-family: 'IBM Plex Mono', ui-monospace, Consolas, monospace; font-size: 12px; background: var(--card); color: var(--text); border: 3px solid var(--text); border-radius: 10px; padding: 8px 12px; min-height: 40px; cursor: pointer; }",
  '.lang button[aria-pressed="true"] { background: var(--text); color: var(--ground); }',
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
  '.reply-box { display: flex; flex-direction: column; gap: 8px; border-top: 3px solid var(--text); padding-top: 12px; }',
  '.replies-title { font-family: \'Rubik\', system-ui, sans-serif; font-weight: 800; font-size: 15px; text-transform: uppercase; letter-spacing: 0.06em; margin: 0; }',
  '.reply-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px; }',
  '.reply-item { border: 3px solid var(--text); border-radius: 10px; padding: 10px; }',
  '.reply-item[data-read="no"] { border-style: dashed; }',
  '.reply-meta { font-family: \'IBM Plex Mono\', ui-monospace, Consolas, monospace; font-size: 11px; color: var(--muted); margin: 0; }',
  '.reply-text { white-space: pre-wrap; font-size: 14px; margin: 4px 0 0; }',
  '.thumbs, .images, .reply-images { display: flex; flex-wrap: wrap; gap: 8px; margin: 0; }',
  '.thumb { position: relative; display: block; flex: none; width: 64px; height: 64px; margin: 0; padding: 0; border: 3px solid var(--text); border-radius: 10px; overflow: hidden; }',
  '.thumb img { width: 100%; height: 100%; object-fit: cover; display: block; }',
  '.thumb-remove { position: absolute; top: 2px; right: 2px; width: 22px; height: 22px; padding: 0; border: 2px solid var(--text); border-radius: 999px; background: var(--yellow); color: var(--ground); font-weight: 800; font-size: 13px; line-height: 1; cursor: pointer; }',
  '.images a.thumb, .reply-images a.thumb { width: 96px; height: 96px; }',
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
  '.chip { font-family: \'IBM Plex Mono\', ui-monospace, Consolas, monospace; font-size: 11px; font-weight: 600; color: var(--ground); border-radius: 6px; padding: 2px 7px; white-space: nowrap; }',
  '.meta { display: flex; flex-wrap: wrap; gap: 6px 8px; align-items: center; margin: 0; }',
  '.plan-no { font-family: \'IBM Plex Mono\', ui-monospace, Consolas, monospace; font-size: 13px; font-weight: 600; color: var(--muted); }',
  '.chip-0 { background: #FFD166; }',
  '.chip-1 { background: #B9A8FF; }',
  '.chip-2 { background: #7BE495; }',
  '.chip-3 { background: #7FD8FF; }',
  '.chip-4 { background: #FF8A65; }',
  '.chip-bug { background: var(--coral); }',
  '.id { font-family: \'IBM Plex Mono\', ui-monospace, Consolas, monospace; font-size: 11px; color: var(--muted); }',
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
  '.intake-idea { font-size: 18px; font-weight: 800; line-height: 1.25; white-space: pre-line; margin: 0; }',
  '.intake .chip { align-self: flex-start; }',
  '.tabs { display: flex; flex-wrap: wrap; gap: 8px; }',
  '.views { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; border-bottom: 3px solid #4A4580; padding-bottom: 14px; }',
  '.views button { font-family: \'Rubik\', system-ui, sans-serif; font-weight: 800; font-size: 15px; text-transform: uppercase; letter-spacing: 0.06em; background: transparent; color: var(--text); border: 3px solid var(--text); border-radius: 10px; padding: 8px 16px; min-height: 40px; cursor: pointer; display: inline-flex; gap: 8px; align-items: center; }',
  '.views button[aria-pressed="true"] { background: var(--text); color: var(--ground); }',
  '.tab-count { font-family: \'IBM Plex Mono\', ui-monospace, Consolas, monospace; font-size: 12px; font-weight: 600; border: 2px solid currentColor; border-radius: 999px; padding: 1px 8px; }',
  '.tab-yes { font-family: \'IBM Plex Mono\', ui-monospace, Consolas, monospace; font-size: 11px; font-weight: 600; color: var(--ground); background: var(--yellow); border-radius: 6px; padding: 2px 7px; }',
  '.wrap[data-view="intake"] #board > :not(.tabs) { display: none; }',
  '.wrap[data-view="intake"] #plan { display: none; }',
  '.intake-view { display: flex; flex-wrap: wrap; gap: 22px; align-items: stretch; }',
  '.intake-view[hidden] { display: none; }',
  '.intake-now { flex: 999 1 520px; background: var(--card); border: 3px solid var(--text); border-radius: 12px; padding: 18px; box-shadow: 6px 6px 0 #B9A8FF; display: flex; flex-direction: column; gap: 12px; min-width: 0; }',
  '.intake-wait { flex: 1 1 300px; background: var(--card); border: 3px solid var(--text); border-radius: 12px; padding: 18px; box-shadow: 6px 6px 0 #0E0C24; display: flex; flex-direction: column; gap: 12px; min-width: 0; }',
  '.intake-head { display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap; }',
  '.intake-title { font-family: \'Rubik\', system-ui, sans-serif; font-weight: 800; font-size: 15px; text-transform: uppercase; letter-spacing: 0.06em; }',
  '.wait-row, .failed-row { display: flex; gap: 10px; align-items: flex-start; border-top: 2px solid #4A4580; padding-top: 10px; }',
  '.row-body { display: flex; flex-direction: column; gap: 4px; min-width: 0; flex: 1; }',
  '.row-acts { display: flex; flex-direction: column; gap: 6px; }',
  '.wait-no { font-family: \'IBM Plex Mono\', ui-monospace, Consolas, monospace; font-size: 12px; color: var(--muted); min-width: 18px; }',
  '.wait-top { display: flex; gap: 6px; flex-wrap: wrap; align-items: center; }',
  '.wait-repo { font-family: \'IBM Plex Mono\', ui-monospace, Consolas, monospace; font-size: 11px; color: var(--muted); }',
  '.wait-idea, .failed-idea { font-size: 14px; line-height: 1.3; margin: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }',
  '.failed-reason { font-size: 12px; line-height: 1.4; color: var(--coral); margin: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }',
  '.chip-feature { background: #B9A8FF; }',
  '.chip-failed { background: var(--coral); }',
  '.add-repo { font-family: \'IBM Plex Mono\', ui-monospace, Consolas, monospace; font-size: 13px; font-weight: 600; color: var(--yellow); background: transparent; border: 3px dashed var(--yellow); border-radius: 999px; padding: 7px 14px; text-decoration: none; }',
  '.attach { background: var(--card); border: 3px solid var(--text); border-radius: 12px; padding: 18px; box-shadow: 6px 6px 0 var(--sky); display: flex; flex-direction: column; gap: 12px; }',
  '.attach input { font-family: \'IBM Plex Mono\', ui-monospace, Consolas, monospace; font-size: 14px; background: var(--ground); color: var(--text); border: 3px solid var(--text); border-radius: 10px; padding: 10px; max-width: 520px; width: 100%; box-sizing: border-box; }',
  '.found { padding-left: 0; margin: 0; list-style: none; display: flex; flex-direction: column; gap: 8px; font-size: 14px; }',
  '.found li { display: flex; gap: 10px; align-items: baseline; flex-wrap: wrap; }',
  '.tag { font-family: \'IBM Plex Mono\', ui-monospace, Consolas, monospace; font-size: 12px; font-weight: 600; color: var(--ground); border-radius: 6px; padding: 2px 7px; min-width: 52px; text-align: center; }',
  '.tag-found { background: var(--green); }',
  '.tag-adds { background: var(--yellow); }',
  '.tag-none { background: var(--coral); }',
  '.later { border: 3px dashed var(--muted); border-radius: 10px; padding: 10px; font-size: 13px; color: var(--muted); }',
  '.intake-dir { gap: 18px; }',
  '.dir-labels { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }',
  '.dir-state { font-family: \'IBM Plex Mono\', ui-monospace, Consolas, monospace; font-size: 11px; color: var(--yellow); border: 2px solid var(--yellow); border-radius: 999px; padding: 1px 9px; margin-left: auto; }',
  '.chip-plans { background: var(--sky); }',
  '.dir-title { font-family: \'Rubik\', system-ui, sans-serif; font-weight: 800; font-size: 22px; line-height: 1.2; margin: 0; }',
  '.dir-idea { font-size: 13px; font-style: italic; color: var(--muted); border-left: 4px solid var(--muted); padding-left: 10px; white-space: pre-line; margin: 0; }',
  '.dir-summary { font-family: \'Rubik\', system-ui, sans-serif; font-size: 16px; line-height: 1.5; max-width: 760px; margin: 0; }',
  '.dir-sec { display: flex; flex-direction: column; gap: 10px; min-width: 0; }',
  '.dir-head { font-family: \'IBM Plex Mono\', ui-monospace, Consolas, monospace; font-size: 11px; letter-spacing: 0.08em; text-transform: uppercase; color: var(--muted); margin: 0; }',
  '.dir-ba { display: grid; grid-template-columns: 1fr 40px 1fr; gap: 12px; align-items: center; }',
  '.dir-box { background: var(--ground); border: 2px solid var(--text); border-radius: 10px; padding: 12px; display: flex; flex-direction: column; gap: 8px; min-width: 0; }',
  '.dir-before { border-color: var(--coral); }',
  '.dir-after { border-color: var(--green); }',
  '.dir-lab { font-size: 12px; font-weight: 600; }',
  '.dir-before .dir-lab { color: var(--coral); }',
  '.dir-after .dir-lab { color: var(--green); }',
  '.dir-lanes { display: grid; grid-template-columns: repeat(auto-fit, minmax(0, 1fr)); gap: 8px; }',
  '.dir-lane { display: flex; flex-direction: column; gap: 5px; min-width: 0; }',
  '.dir-ln { font-family: \'IBM Plex Mono\', ui-monospace, Consolas, monospace; font-size: 10px; color: var(--muted); }',
  '.mini { font-family: \'IBM Plex Mono\', ui-monospace, Consolas, monospace; font-size: 11px; background: var(--card); border: 2px solid var(--text); border-radius: 6px; padding: 4px 6px; overflow-wrap: anywhere; }',
  '.mini-run { border-color: var(--sky); color: var(--sky); }',
  '.mini-wrong { border-color: var(--coral); color: var(--coral); }',
  '.dir-arrow { font-size: 26px; color: var(--yellow); text-align: center; }',
  '.dir-cols { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; }',
  '.dir-in, .dir-out { font-size: 13px; border-collapse: collapse; width: 100%; }',
  '.dir-in td, .dir-out td { padding: 7px 8px; border-bottom: 1px solid #4a4580; line-height: 1.4; vertical-align: top; }',
  '.dir-in td:first-child, .dir-out td:first-child { width: 22px; font-weight: 800; }',
  '.dir-in td:first-child { color: var(--green); }',
  '.dir-out td:first-child { color: var(--muted); }',
  '.dir-check { background: var(--ground); border: 2px solid var(--green); border-radius: 10px; padding: 12px 14px; display: flex; flex-direction: column; gap: 6px; font-size: 13px; }',
  ".dir-check > div::before { content: '☐ '; color: var(--green); }",
  '.dir-q { background: var(--ground); border: 2px solid var(--yellow); border-radius: 10px; padding: 12px 14px; display: flex; flex-direction: column; gap: 8px; }',
  '.dir-q > p { font-size: 14px; font-weight: 600; line-height: 1.4; margin: 0; }',
  '.dir-opts { display: flex; flex-wrap: wrap; gap: 6px; }',
  '.opt { font-family: inherit; font-size: 12px; background: transparent; color: var(--muted); border: 2px solid var(--muted); border-radius: 999px; padding: 3px 10px; cursor: pointer; }',
  '.opt-rec { border-color: var(--yellow); color: var(--yellow); }',
  '.opt[aria-pressed="true"] { background: var(--yellow); color: var(--ground); border-color: var(--yellow); }',
  '.dir-refs { display: flex; flex-wrap: wrap; gap: 6px; }',
  '.intake code { font-family: \'IBM Plex Mono\', ui-monospace, Consolas, monospace; font-size: 12px; background: var(--ground); color: var(--sky); padding: 1px 5px; border-radius: 4px; }',
  '.dir-parts { margin: 0; padding-left: 20px; font-size: 13px; }',
  '.dir-btns { display: flex; flex-wrap: wrap; gap: 10px; }',
  '.dir-x { font-family: \'Rubik\', system-ui, sans-serif; font-weight: 600; font-size: 13px; background: transparent; color: var(--muted); border: none; text-decoration: underline; cursor: pointer; padding: 9px 4px; }',
  '@media (max-width: 640px) { .dir-cols, .dir-ba { grid-template-columns: 1fr; } .dir-arrow { transform: rotate(90deg); } }',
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
  "var replyForm = document.getElementById('reply-form');",
  "var replyText = document.getElementById('reply-text');",
  "var replySend = replyForm.querySelector('.send');",
  "var replyRefused = replyForm.querySelector('.refused');",
  "var replyThumbs = document.getElementById('reply-thumbs');",
  "var replyImages = imageBox(replyText, replyThumbs, replyRefused);",
  "var PICK = 'Pick a card to see its plan here.';",
  "var intakeSection = document.getElementById('intake');",
  "var intakeForm = document.getElementById('intake-form');",
  "var intakeSelect = intakeForm.querySelector('select');",
  "var intakeIdea = intakeForm.querySelector('textarea');",
  "var intakeRefused = intakeForm.querySelector('.refused');",
  "var intakeCancel = document.getElementById('intake-cancel');",
  "var intakeList = document.getElementById('intake-list');",
  "var intakeThumbs = document.getElementById('intake-thumbs');",
  "var intakeImages = imageBox(intakeIdea, intakeThumbs, intakeRefused);",
  "var page = document.getElementById('page');",
  "var tabBoard = document.getElementById('tab-board');",
  "var tabIntake = document.getElementById('tab-intake');",
  "var intakeCount = document.getElementById('intake-count');",
  "var intakeYes = document.getElementById('intake-yes');",
  "var intakeView = document.getElementById('intake-view');",
  "var intakeNow = document.getElementById('intake-now');",
  "var intakeWaitingCount = document.getElementById('intake-waiting-count');",
  "var intakeFailed = document.getElementById('intake-failed');",
  'var repoList = [];',
  'var correcting = null;',
  'var heldIntakes = null;',
  'var picks = {};',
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
  "  replyImages.clear();",
  "  if (chosen !== null) chosen.removeAttribute('aria-current');",
  "  card.setAttribute('aria-current', 'true');",
  '  chosen = card;',
  "  pick = { repo: card.getAttribute('data-repo'), id: card.getAttribute('data-id') };",
  '  planClose.hidden = false;',
  '  replyForm.hidden = false;',
  "  replyText.value = '';",
  '  replyRefused.hidden = true;',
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
  '  replyForm.hidden = true;',
  "  replyText.value = '';",
  "  replyImages.clear();",
  '  planBody.textContent = PICK;',
  '}',
  "function imageBox(area, thumbs, refused) {",
  "  var TYPES = { 'image/png': true, 'image/jpeg': true, 'image/webp': true };",
  "  var MAX_BYTES = 5 * 1024 * 1024;",
  "  var MAX_COUNT = 5;",
  "  var list = [];",
  "  var pending = 0;",
  "  function draw() {",
  "    thumbs.textContent = '';",
  "    thumbs.hidden = list.length === 0;",
  "    for (var i = 0; i < list.length; i++) thumbs.appendChild(thumb(list[i], i + 1));",
  "  }",
  "  function thumb(item, n) {",
  "    var fig = document.createElement('figure');",
  "    fig.className = 'thumb';",
  "    var img = document.createElement('img');",
  "    img.src = item.url;",
  "    img.alt = 'Image ' + n;",
  "    var remove = document.createElement('button');",
  "    remove.type = 'button';",
  "    remove.className = 'thumb-remove';",
  "    remove.setAttribute('aria-label', 'Remove image ' + n);",
  "    remove.textContent = '\\u00d7';",
  "    remove.addEventListener('click', function () {",
  "      list.splice(list.indexOf(item), 1);",
  "      draw();",
  "    });",
  "    fig.appendChild(img);",
  "    fig.appendChild(remove);",
  "    return fig;",
  "  }",
  "  function refuse(line) {",
  "    refused.textContent = line;",
  "    refused.hidden = false;",
  "  }",
  "  function take(file) {",
  "    if (TYPES[file.type] !== true) return refuse('Only png, jpeg or webp images.');",
  "    if (file.size > MAX_BYTES) return refuse('An image is at most 5 MB.');",
  "    if (list.length + pending >= MAX_COUNT) return refuse('At most 5 images per message.');",
  "    pending += 1;",
  "    var reader = new FileReader();",
  "    reader.onload = function () {",
  "      var url = reader.result;",
  "      pending -= 1;",
  "      list.push({ type: file.type, data: url.slice(url.indexOf(',') + 1), url: url });",
  "      draw();",
  "    };",
  "    reader.readAsDataURL(file);",
  "  }",
  "  area.addEventListener('paste', function (e) {",
  "    var items = e.clipboardData ? e.clipboardData.items : [];",
  "    var picked = [];",
  "    for (var i = 0; i < items.length; i++) {",
  "      var f = items[i].kind === 'file' && items[i].type.indexOf('image/') === 0 ? items[i].getAsFile() : null;",
  "      if (f) picked.push(f);",
  "    }",
  "    if (picked.length === 0) return;",
  "    e.preventDefault();",
  "    for (var j = 0; j < picked.length; j++) take(picked[j]);",
  "  });",
  "  area.addEventListener('dragover', function (e) {",
  "    var types = e.dataTransfer ? e.dataTransfer.types : [];",
  "    for (var i = 0; i < types.length; i++) {",
  "      if (types[i] === 'Files') {",
  "        e.preventDefault();",
  "        return;",
  "      }",
  "    }",
  "  });",
  "  area.addEventListener('drop', function (e) {",
  "    e.preventDefault();",
  "    var files = e.dataTransfer.files;",
  "    for (var i = 0; i < files.length; i++) take(files[i]);",
  "  });",
  "  return {",
  "    images: function () {",
  "      return list.map(function (x) { return { type: x.type, data: x.data }; });",
  "    },",
  "    clear: function () {",
  "      list = [];",
  "      draw();",
  "    },",
  "  };",
  "}",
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
  "  var chip = e.target.closest('a[data-act=\"attach\"]');",
  '  if (chip !== null) { e.preventDefault(); openAttach(); return; }',
  '  if (answerClick(e, false)) return;',
  "  var hit = e.target.closest('article.card');",
  "  if (e.target.closest('[data-question]') === null && hit !== null) select(hit);",
  '});',
  "board.addEventListener('submit', function (e) { answerSubmit(e, false); });",
  "replyForm.addEventListener('submit', function (e) {",
  '  e.preventDefault();',
  '  e.stopPropagation();',
  '  if (pick === null) return;',
  '  var asked = pick;',
  '  replySend.disabled = true;',
  "  var images = replyImages.images();",
  '  replyRefused.hidden = true;',
  "  postJson('/reply', {",
  "    repo: asked.repo, plan: asked.id, text: replyText.value, images: images.length > 0 ? images : undefined,",
  "  })",
  '    .then(function (reply) {',
  '      replySend.disabled = false;',
  '      if (reply.ok) {',
  '        said.textContent = reply.said;',
  '        said.hidden = false;',
  "        replyText.value = '';",
  "        replyImages.clear();",
  '        if (pick === asked) load(true);',
  '      } else {',
  '        replyRefused.textContent = reply.reason;',
  '        replyRefused.hidden = false;',
  '      }',
  '    }, function () {',
  '      replySend.disabled = false;',
  "      replyRefused.textContent = 'The board cannot reach the daemon.';",
  '      replyRefused.hidden = false;',
  '    });',
  '});',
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
  'function tabRepo() {',
  "  var picked = new URLSearchParams(location.search).get('repo');",
  "  if (picked !== null && picked !== '') return picked;",
  "  return repoList.length > 0 ? repoList[0].path : '';",
  '}',
  'function showView(name) {',
  "  page.setAttribute('data-view', name);",
  "  tabBoard.setAttribute('aria-pressed', String(name === 'board'));",
  "  tabIntake.setAttribute('aria-pressed', String(name === 'intake'));",
  '  intakeView.hidden = name !== \'intake\';',
  '}',
  "tabBoard.addEventListener('click', function () { showView('board'); });",
  "tabIntake.addEventListener('click', function () { showView('intake'); });",
  "showView('board');",
  'function fillRepos(repos) {',
  "  intakeSelect.textContent = '';",
  '  for (var i = 0; i < repos.length; i++) {',
  "    var option = el('option', '', repos[i].name);",
  '    option.value = repos[i].path;',
  '    intakeSelect.appendChild(option);',
  '  }',
  '}',
  'function showSection() {',
  '  intakeSection.hidden = intakeForm.hidden;',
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
  "function viewOf(text) {",
  "  if (typeof text !== 'string' || text.charAt(0) !== '{') return null;",
  '  var v;',
  '  try { v = JSON.parse(text); } catch (e) { return null; }',
  "  if (!isObj(v) || typeof v.title !== 'string' || typeof v.summary !== 'string') return null;",
  '  return v;',
  '}',
  "function isObj(v) { return v !== null && typeof v === 'object'; }",
  "function isPic(v) { return isObj(v) && Array.isArray(v.lanes); }",
  "function count(v) { return typeof v === 'number' && isFinite(v) && v > 0 ? Math.floor(v) : 0; }",
  'function cutIdea(text) {',
  '  if (text.length <= 120) return text;',
  '  var head = text.slice(0, 120);',
  "  var at = head.lastIndexOf(' ');",
  "  return (at < 0 ? head : head.slice(0, at)) + '…';",
  '}',
  'function cutLines(text) {',
  "  var rows = text.replace(/\\r\\n?/g, '\\n').replace(/\\s+$/, '').split('\\n');",
  '  var shown = [];',
  '  for (var i = 0; i < rows.length && i < 4; i++) shown.push(cutIdea(rows[i]));',
  "  var out = shown.join('\\n').replace(/\\s+$/, '');",
  "  if (rows.length > 4 && out.slice(-1) !== '…') out += '…';",
  '  return out;',
  '}',
  'function inline(parent, text) {',
  "  var parts = plain(text).split('`');",
  '  if (parts.length % 2 === 0) {',
  '    var last = parts.pop();',
  "    parts[parts.length - 1] += '`' + last;",
  '  }',
  '  for (var i = 0; i < parts.length; i++) {',
  "    if (parts[i] === '') continue;",
  "    parent.appendChild(i % 2 === 0 ? el('span', '', parts[i]) : el('code', '', parts[i]));",
  '  }',
  '  return parent;',
  '}',
  'function sectionOf(head) {',
  "  var sec = el('div', 'dir-sec');",
  "  sec.appendChild(el('p', 'dir-head', head));",
  '  return sec;',
  '}',
  'function miniOf(card) {',
  "  var cls = card.state === 'run' ? 'mini mini-run' : (card.state === 'wrong' ? 'mini mini-wrong' : 'mini');",
  '  var text = plain(card.text);',
  '  var pr = card.progress;',
  '  if (isObj(pr)) {',
  '    var done = count(pr.done);',
  '    var total = count(pr.total);',
  "    text += ' ' + '▰'.repeat(done) + '▱'.repeat(Math.max(0, total - done)) + ' ' + done + '/' + total;",
  '  }',
  "  return el('span', cls, text);",
  '}',
  'function picture(pic, cls) {',
  "  var box = el('div', 'dir-box ' + cls);",
  "  box.appendChild(el('span', 'dir-lab', plain(pic.label)));",
  "  var lanes = el('div', 'dir-lanes');",
  '  for (var i = 0; i < pic.lanes.length; i++) {',
  '    var lane = pic.lanes[i];',
  '    if (!isObj(lane)) continue;',
  "    var col = el('div', 'dir-lane');",
  "    col.appendChild(el('span', 'dir-ln', plain(lane.name)));",
  '    var cards = Array.isArray(lane.cards) ? lane.cards : [];',
  '    for (var j = 0; j < cards.length; j++) if (isObj(cards[j])) col.appendChild(miniOf(cards[j]));',
  '    lanes.appendChild(col);',
  '  }',
  '  box.appendChild(lanes);',
  '  return box;',
  '}',
  'function tableSec(head, cls, mark, items) {',
  '  var sec = sectionOf(head);',
  "  var table = el('table', cls);",
  '  for (var i = 0; i < items.length; i++) {',
  "    var row = el('tr');",
  "    row.appendChild(el('td', '', mark));",
  "    row.appendChild(inline(el('td'), items[i]));",
  '    table.appendChild(row);',
  '  }',
  '  sec.appendChild(table);',
  '  return sec;',
  '}',
  'function choicesOf(id) {',
  '  var pk = picks[id] || {};',
  '  var list = [];',
  '  for (var k in pk) list.push({ point: Number(k), option: pk[k] });',
  '  list.sort(function (a, b) { return a.point - b.point; });',
  '  return list;',
  '}',
  'function withChoices(body, id) {',
  '  var list = choicesOf(id);',
  '  if (list.length > 0) body.choices = list;',
  '  return body;',
  '}',
  'function forget(id) {',
  '  return function () { delete picks[id]; };',
  '}',
  'function pickOption(pk, pi, group, o) {',
  '  return function () {',
  '    if (pk[pi] === o) delete pk[pi];',
  '    else pk[pi] = o;',
  "    for (var j = 0; j < group.length; j++) group[j].setAttribute('aria-pressed', String(pk[pi] === j));",
  '  };',
  '}',
  'function optsOf(id, pi, point) {',
  "  var row = el('div', 'dir-opts');",
  '  var pk = picks[id] || (picks[id] = {});',
  '  var options = Array.isArray(point.options) ? point.options : [];',
  '  var group = [];',
  '  for (var o = 0; o < options.length; o++) {',
  '    var top = point.recommended === o;',
  "    var b = button((top ? '★ ' : '') + plain(options[o]), top ? 'opt opt-rec' : 'opt', pickOption(pk, pi, group, o));",
  "    b.setAttribute('data-point', String(pi));",
  "    b.setAttribute('data-option', String(o));",
  "    b.setAttribute('aria-pressed', String(pk[pi] === o));",
  '    group.push(b);',
  '    row.appendChild(b);',
  '  }',
  '  return row;',
  '}',
  'function drawView(box, rec, view) {',
  "  var labels = isObj(view.labels) ? view.labels : {};",
  "  var row = el('div', 'dir-labels');",
  "  row.appendChild(el('span', 'chip chip-0', nameOf(rec.repo)));",
  "  if (labels.bug === true) row.appendChild(el('span', 'chip chip-bug', 'bug'));",
  "  if (typeof labels.plans === 'number') row.appendChild(el('span', 'chip chip-plans', labels.plans + (labels.plans === 1 ? ' plan' : ' plans')));",
  "  row.appendChild(el('span', 'dir-state', 'waiting for your yes'));",
  '  box.appendChild(row);',
  "  box.appendChild(el('h3', 'dir-title', view.title));",
  "  var idea = typeof view.idea === 'string' ? view.idea : plain(rec.idea);",
  "  box.appendChild(el('p', 'dir-idea', 'Your idea: “' + cutLines(idea) + '”'));",
  "  box.appendChild(el('p', 'dir-summary', view.summary));",
  '  var ba = view.beforeAfter;',
  '  if (isObj(ba) && isPic(ba.before) && isPic(ba.after)) {',
  "    var what = sectionOf('What changes');",
  "    var grid = el('div', 'dir-ba');",
  "    grid.appendChild(picture(ba.before, 'dir-before'));",
  "    grid.appendChild(el('div', 'dir-arrow', '→'));",
  "    grid.appendChild(picture(ba.after, 'dir-after'));",
  '    what.appendChild(grid);',
  '    box.appendChild(what);',
  '  }',
  '  var ins = Array.isArray(view.in);',
  '  var outs = Array.isArray(view.out);',
  '  if (ins || outs) {',
  "    var cols = el('div', 'dir-cols');",
  "    if (ins) cols.appendChild(tableSec('In', 'dir-in', '✓', view.in));",
  "    if (outs) cols.appendChild(tableSec('Out', 'dir-out', '–', view.out));",
  '    box.appendChild(cols);',
  '  }',
  '  if (Array.isArray(view.doneWhen)) {',
  "    var done = sectionOf('Done when');",
  "    var check = el('div', 'dir-check');",
  '    for (var d = 0; d < view.doneWhen.length; d++) check.appendChild(inline(el(\'div\'), view.doneWhen[d]));',
  '    done.appendChild(check);',
  '    box.appendChild(done);',
  '  }',
  '  if (Array.isArray(view.openPoints)) {',
  "    var ask = sectionOf('Open points · the planner decides, unless you pick');",
  '    for (var p = 0; p < view.openPoints.length; p++) {',
  '      var point = view.openPoints[p];',
  '      if (!isObj(point)) continue;',
  "      var q = el('div', 'dir-q');",
  "      q.appendChild(inline(el('p'), point.question));",
  '      q.appendChild(optsOf(rec.id, p, point));',
  '      ask.appendChild(q);',
  '    }',
  '    box.appendChild(ask);',
  '  }',
  '  if (Array.isArray(view.evidence)) {',
  "    var refs = sectionOf('Evidence');",
  "    var list = el('div', 'dir-refs');",
  '    for (var e = 0; e < view.evidence.length; e++) list.appendChild(el(\'code\', \'\', plain(view.evidence[e])));',
  '    refs.appendChild(list);',
  '    box.appendChild(refs);',
  '  }',
  '  if (Array.isArray(view.parts)) {',
  "    var parts = sectionOf('Parts');",
  "    var ol = el('ol', 'dir-parts');",
  '    for (var k = 0; k < view.parts.length; k++) ol.appendChild(el(\'li\', \'\', plain(view.parts[k])));',
  '    parts.appendChild(ol);',
  '    box.appendChild(parts);',
  '  }',
  '}',
  'function ideaParts(idea) {',
  '  var kept = [];',
  '  var names = [];',
  "  var lines = plain(idea).split('\\n');",
  '  for (var i = 0; i < lines.length; i++) {',
  "    var m = /^Image: .*[\\\\/](idea-[1-5]\\.(png|jpg|webp))$/.exec(lines[i]);",
  '    if (m === null) kept.push(lines[i]);',
  '    else names.push(m[1]);',
  '  }',
  "  return { text: kept.join('\\n').replace(/\\s+$/, ''), names: names };",
  '}',
  'function ideaImages(rec, names) {',
  "  var box = el('div', 'images');",
  '  for (var i = 0; i < names.length; i++) {',
  "    var src = '/attachment?repo=' + encodeURIComponent(rec.repo) + '&id=' + encodeURIComponent('intake-' + rec.id) + '&name=' + encodeURIComponent(names[i]);",
  "    var link = el('a', 'thumb');",
  "    link.setAttribute('href', src);",
  "    link.setAttribute('target', '_blank');",
  "    link.setAttribute('rel', 'noopener');",
  "    var img = el('img');",
  "    img.setAttribute('src', src);",
  "    img.setAttribute('alt', names[i]);",
  "    img.setAttribute('loading', 'lazy');",
  '    link.appendChild(img);',
  '    box.appendChild(link);',
  '  }',
  '  return box;',
  '}',
  'function recordOf(rec) {',
  "  var box = el('div', 'intake');",
  "  box.setAttribute('data-intake', rec.id);",
  "  var refused = el('p', 'refused');",
  "  refused.setAttribute('role', 'alert');",
  '  refused.hidden = true;',
  "  var view = rec.state === 'waiting' ? viewOf(rec.direction) : null;",
  "  if (view !== null) box.className = 'intake intake-dir';",
  '  if (view === null) {',
  "    box.appendChild(el('span', 'chip chip-0', nameOf(rec.repo)));",
  "    var idea = ideaParts(rec.idea);",
  "    box.appendChild(el('p', 'intake-idea', idea.text));",
  "    if (idea.names.length > 0) box.appendChild(ideaImages(rec, idea.names));",
  '  }',
  "  if (rec.state === 'running') {",
  "    box.appendChild(el('p', 'progress', 'The intake reads the repo. This takes minutes; you can close the page and come back.'));",
  '  }',
  "  if (rec.state === 'waiting') {",
  "    var correct = el('div', 'correct');",
  '    correct.hidden = true;',
  "    var area = el('textarea');",
  "    area.setAttribute('aria-label', 'Your correction');",
  '    correct.appendChild(area);',
  "    correct.appendChild(button('Send', 'send', function () {",
  "      intakeAct('/intake/yes', withChoices({ id: rec.id, correction: area.value }, rec.id), refused, function () {",
  '        correcting = null;',
  '        correct.hidden = true;',
  "        area.value = '';",
  '        delete picks[rec.id];',
  '      });',
  '    }));',
  "    correct.appendChild(button('Cancel', 'reply', function () {",
  '      correct.hidden = true;',
  "      area.value = '';",
  '      correcting = null;',
  '      if (heldIntakes !== null) drawIntakes(heldIntakes);',
  '    }));',
  "    var yes = button('Yes, start it', 'follow', function () { intakeAct('/intake/yes', withChoices({ id: rec.id }, rec.id), refused, forget(rec.id)); });",
  "    var fix = button('Correct it', 'reply', function () {",
  '      correct.hidden = false;',
  '      correcting = rec.id;',
  '      area.focus();',
  '    });',
  "    var stop = button('Cancel', view === null ? 'reply' : 'dir-x', function () { intakeAct('/intake/cancel', { id: rec.id }, refused, null); });",
  '    if (view === null) {',
  "      var pre = el('pre', 'direction');",
  '      pre.textContent = plain(rec.direction);',
  '      box.appendChild(pre);',
  "      if (rec.error !== null) box.appendChild(el('p', 'refused', plain(rec.error)));",
  '      box.appendChild(yes);',
  '      box.appendChild(fix);',
  '      box.appendChild(stop);',
  '      box.appendChild(correct);',
  '    } else {',
  '      drawView(box, rec, view);',
  "      if (rec.error !== null) box.appendChild(el('p', 'refused', plain(rec.error)));",
  '      box.appendChild(correct);',
  "      var row = el('div', 'dir-btns');",
  '      row.appendChild(yes);',
  '      row.appendChild(fix);',
  '      row.appendChild(stop);',
  '      box.appendChild(row);',
  '    }',
  '  }',
  "  if (rec.state === 'writing') box.appendChild(el('p', 'progress', 'Writing the goals…'));",
  '  box.appendChild(refused);',
  '  return box;',
  '}',
  'function isBug(rec) {',
  '  var view = viewOf(rec.direction);',
  '  if (view !== null && isObj(view.labels) && view.labels.bug === true) return true;',
  "  return ideaParts(rec.idea).text.indexOf('Bug:') === 0;",
  '}',
  'function waitRow(rec, pos) {',
  "  var row = el('div', 'wait-row');",
  "  row.setAttribute('data-intake', rec.id);",
  "  var refused = el('p', 'refused');",
  "  refused.setAttribute('role', 'alert');",
  '  refused.hidden = true;',
  "  var body = el('div', 'row-body');",
  "  var top = el('span', 'wait-top');",
  '  var bug = isBug(rec);',
  "  top.appendChild(el('span', bug ? 'chip chip-bug' : 'chip chip-feature', bug ? 'bug' : 'feature'));",
  "  top.appendChild(el('span', 'wait-repo', nameOf(rec.repo)));",
  '  body.appendChild(top);',
  "  body.appendChild(el('p', 'wait-idea', cutIdea(ideaParts(rec.idea).text)));",
  '  body.appendChild(refused);',
  "  row.appendChild(el('span', 'wait-no', String(pos)));",
  '  row.appendChild(body);',
  "  row.appendChild(button('Remove', 'reply', function () { intakeAct('/intake/cancel', { id: rec.id }, refused, null); }));",
  '  return row;',
  '}',
  'function failedRow(rec) {',
  "  var row = el('div', 'failed-row');",
  "  row.setAttribute('data-intake', rec.id);",
  "  var refused = el('p', 'refused');",
  "  refused.setAttribute('role', 'alert');",
  '  refused.hidden = true;',
  "  var body = el('div', 'row-body');",
  "  var top = el('span', 'wait-top');",
  "  top.appendChild(el('span', 'chip chip-failed', 'failed'));",
  "  top.appendChild(el('span', 'wait-repo', nameOf(rec.repo)));",
  '  body.appendChild(top);',
  "  body.appendChild(el('p', 'failed-idea', ideaParts(rec.idea).text));",
  "  body.appendChild(el('p', 'failed-reason', plain(rec.error)));",
  '  body.appendChild(refused);',
  "  var acts = el('div', 'row-acts');",
  "  acts.appendChild(button('Retry', 'follow', function () { intakeAct('/intake/retry', { id: rec.id }, refused, null); }));",
  "  acts.appendChild(button('Remove', 'reply', function () { intakeAct('/intake/cancel', { id: rec.id }, refused, null); }));",
  "  row.appendChild(el('span', 'wait-no', '!'));",
  '  row.appendChild(body);',
  '  row.appendChild(acts);',
  '  return row;',
  '}',
  'function byAt(a, b) { return a.at - b.at; }',
  'function drawIntakes(list) {',
  '  if (correcting !== null) {',
  '    heldIntakes = list;',
  '    return;',
  '  }',
  '  heldIntakes = null;',
  '  var open = [];',
  '  var failed = [];',
  '  for (var i = 0; i < list.length; i++) {',
  '    var s = list[i].state;',
  "    if (s === 'running' || s === 'waiting' || s === 'writing') open.push(list[i]);",
  "    else if (s === 'failed') failed.push(list[i]);",
  '  }',
  '  open.sort(byAt);',
  '  failed.sort(byAt);',
  '  intakeCount.textContent = String(open.length + failed.length);',
  "  intakeYes.hidden = !(open.length > 0 && open[0].state === 'waiting');",
  "  intakeNow.textContent = '';",
  "  intakeNow.appendChild(open.length > 0 ? recordOf(open[0]) : el('p', 'empty', 'No intake runs. Add a goal to start one.'));",
  "  intakeWaitingCount.textContent = String(open.length > 0 ? open.length - 1 : 0);",
  "  intakeList.textContent = '';",
  "  if (open.length < 2) intakeList.appendChild(el('p', 'hint', 'Nothing waits. A new goal starts at once.'));",
  '  for (var j = 1; j < open.length; j++) intakeList.appendChild(waitRow(open[j], j));',
  "  intakeFailed.textContent = '';",
  '  for (var k = 0; k < failed.length; k++) intakeFailed.appendChild(failedRow(failed[k]));',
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
  '  attachSection.hidden = true;',
  '});',
  "intakeCancel.addEventListener('click', function () {",
  '  intakeForm.hidden = true;',
  "  intakeIdea.value = '';",
  '  intakeImages.clear();',
  '  intakeRefused.hidden = true;',
  '  showSection();',
  '});',
  "intakeForm.addEventListener('submit', function (e) {",
  '  e.preventDefault();',
  '  intakeRefused.hidden = true;',
  "  var images = intakeImages.images();",
  "  postJson('/intake/new', { repo: tabRepo(), idea: intakeIdea.value, images: images.length > 0 ? images : undefined }).then(function (reply) {",
  '    if (reply.ok !== true) {',
  '      intakeRefused.textContent = reply.reason;',
  '      intakeRefused.hidden = false;',
  '      return;',
  '    }',
  '    intakeForm.hidden = true;',
  "    intakeIdea.value = '';",
  '    intakeImages.clear();',
  '    intakeRefused.hidden = true;',
  '    showSection();',
  '    intakes();',
  '  }, function () {',
  "    intakeRefused.textContent = 'The board cannot reach the daemon.';",
  '    intakeRefused.hidden = false;',
  '  });',
  '});',
  "var attachSection = document.getElementById('attach');",
  "var attachStep = document.getElementById('attach-step');",
  "var attachSteps = [document.getElementById('attach-1'), document.getElementById('attach-2'), document.getElementById('attach-3')];",
  "var attachPath = document.getElementById('attach-path');",
  "var attachCheck = document.getElementById('attach-check');",
  "var attachCancel = document.getElementById('attach-cancel');",
  "var attachRefused1 = document.getElementById('attach-refused-1');",
  "var attachHead = document.getElementById('attach-head');",
  "var attachFound = document.getElementById('attach-found');",
  "var attachSuite = document.getElementById('attach-suite');",
  "var attachNext = document.getElementById('attach-next');",
  "var attachBack2 = document.getElementById('attach-back-2');",
  "var attachRefused2 = document.getElementById('attach-refused-2');",
  "var attachGo = document.getElementById('attach-go');",
  "var attachBack3 = document.getElementById('attach-back-3');",
  "var attachRefused3 = document.getElementById('attach-refused-3');",
  "var attachRoot = '';",
  "var ADDS = { 'selfwind.config.json': 'selfwind.config.json with that suite', '.gitignore': '.selfwind/ as a line in .gitignore', 'AGENTS.md': 'A Selfwind section in AGENTS.md' };",
  'function showAttachStep(n) {',
  '  for (var i = 0; i < attachSteps.length; i++) attachSteps[i].hidden = i !== n - 1;',
  "  attachStep.textContent = 'step ' + n + ' of 3';",
  '}',
  'function openAttach() {',
  '  intakeForm.hidden = true;',
  '  attachSection.hidden = false;',
  '  attachRefused1.hidden = true;',
  '  attachRefused2.hidden = true;',
  '  attachRefused3.hidden = true;',
  '  showAttachStep(1);',
  '  showSection();',
  '}',
  'function fillFound(reply) {',
  '  attachRoot = reply.root;',
  "  attachHead.textContent = 'What Selfwind found in ' + reply.root + ', and what it will add:';",
  '  attachSuite.value = reply.suiteText;',
  '  var rows = [];',
  "  if (plain(reply.remote) === '') rows.push(['found', 'A git repository on branch ' + reply.branch + ', with no remote']);",
  "  else rows.push(['found', 'A git repository on branch ' + reply.branch + ', with the remote ' + reply.remote]);",
  "  if (reply.suite === null) rows.push(['none', 'No test command found: type the one that runs your whole suite']);",
  "  else rows.push(['found', 'Test command from ' + reply.suiteFrom + ': ' + reply.suiteText + ', used as the suite']);",
  "  if (reply.adds.length === 0) rows.push(['found', 'Everything Selfwind needs is already there: nothing to commit']);",
  '  for (var i = 0; i < reply.adds.length; i++) rows.push([\'adds\', ADDS[reply.adds[i]]]);',
  "  attachFound.textContent = '';",
  '  for (var j = 0; j < rows.length; j++) {',
  "    var row = el('li');",
  "    row.appendChild(el('span', 'tag tag-' + rows[j][0], rows[j][0]));",
  "    row.appendChild(el('span', '', rows[j][1]));",
  '    attachFound.appendChild(row);',
  '  }',
  '}',
  "attachCheck.addEventListener('click', function () {",
  '  attachRefused1.hidden = true;',
  "  postJson('/attach/check', { path: attachPath.value }).then(function (reply) {",
  '    if (reply.ok !== true) {',
  '      attachRefused1.textContent = reply.reason;',
  '      attachRefused1.hidden = false;',
  '      return;',
  '    }',
  '    fillFound(reply);',
  '    showAttachStep(2);',
  '  }, function () {',
  "    attachRefused1.textContent = 'The board cannot reach the daemon.';",
  '    attachRefused1.hidden = false;',
  '  });',
  '});',
  "attachCancel.addEventListener('click', function () {",
  '  attachSection.hidden = true;',
  "  attachPath.value = '';",
  '});',
  "attachNext.addEventListener('click', function () { showAttachStep(3); });",
  "attachBack2.addEventListener('click', function () { showAttachStep(1); });",
  "attachBack3.addEventListener('click', function () { showAttachStep(2); });",
  "attachGo.addEventListener('click', function () {",
  '  attachRefused3.hidden = true;',
  "  postJson('/attach/add', { path: attachPath.value, suite: attachSuite.value }).then(function (reply) {",
  '    if (reply.ok !== true) {',
  '      attachRefused3.textContent = reply.reason;',
  '      attachRefused3.hidden = false;',
  '      return;',
  '    }',
  "    location.href = '/?repo=' + encodeURIComponent(reply.root);",
  '  }, function () {',
  "    attachRefused3.textContent = 'The board cannot reach the daemon.';",
  '    attachRefused3.hidden = false;',
  '  });',
  '});',
  'setInterval(function () {',
  '  if (pick !== null) load();',
  '}, 10000);',
  'intakes();',
].join('\n');

// The whole page: one document with the look, the banner and the script that listens for pushes and posts answers.
export function pageHtml(token: string, language: Language = 'en'): string {
  const picks = (Object.keys(NATIVE) as Language[])
    .map((code) => `<button type="button" data-language="${code}" aria-pressed="${code === language}">${NATIVE[code]}</button>`)
    .join('');
  const picker = `<span id="language" class="lang" role="group" aria-label="Language">${picks}</span>`;
  return [
    '<!doctype html>',
    `<html lang="${language}">`,
    '<head>',
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    `<meta name="selfwind-token" content="${escapeHtml(token)}">`,
    `<meta name="selfwind-words" content="${escapeHtml(JSON.stringify(wordsFor(language)))}">`,
    '<title>Selfwind board</title>',
    '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Rubik:wght@500;600;800&family=IBM+Plex+Mono:wght@500;600&display=swap">',
    '<style>',
    CSS,
    '</style>',
    '</head>',
    '<body>',
    '<div class="wrap" id="page" data-view="board">',
    '<header class="top">',
    '<h1 class="brand">selfwind</h1>',
    picker,
    '<div class="top-side"><span id="pill" class="pill"><span class="dot"></span><span id="pill-text">daemon running</span></span><button type="button" id="new-goal" class="new-goal">+ New goal</button></div>',
    '</header>',
    '<div class="views" role="tablist" aria-label="Views">',
    '<button type="button" id="tab-board" aria-pressed="true">Board</button>',
    '<button type="button" id="tab-intake" aria-pressed="false">Intake<span id="intake-count" class="tab-count">0</span><span id="intake-yes" class="tab-yes" hidden>waits for your yes</span></button>',
    '</div>',
    '<p id="offline" class="offline" role="alert" hidden>The board cannot reach the daemon. It shows what it last got and comes back by itself when the daemon runs again.</p>',
    '<div id="said" class="said" role="status" hidden></div>',
    '<section id="intake" class="intake" aria-label="New goal" hidden>',
    '<form id="intake-form" hidden><h2 class="panel-title">New goal</h2><label class="hint" for="intake-idea">Your idea or the bug, in a few words.</label>',
    '<select name="repo" aria-label="Repo"></select>',
    '<textarea id="intake-idea" name="idea" rows="4"></textarea><div id="intake-thumbs" class="thumbs" hidden></div>',
    '<button type="submit" class="send">Show the direction</button> <button type="button" id="intake-cancel" class="reply">Cancel</button>',
    '<p class="refused" role="alert" hidden></p>',
    '</form>',
    '</section>',
    '<section id="attach" class="attach" aria-label="Add a repo" hidden>',
    '<h2 class="panel-title">Add a repo</h2>',
    '<span id="attach-step" class="plan-label">step 1 of 3</span>',
    '<div id="attach-1">',
    '<label class="hint" for="attach-path">The folder of the repo on this PC</label>',
    '<input id="attach-path" name="path" type="text">',
    '<button type="button" id="attach-check" class="send">Check the repo</button> <button type="button" id="attach-cancel" class="reply">Cancel</button>',
    '<p id="attach-refused-1" class="refused" role="alert" hidden></p>',
    '</div>',
    '<div id="attach-2" hidden>',
    '<p id="attach-head" class="hint">What Selfwind found, and what it will add:</p>',
    '<ul id="attach-found" class="found"></ul>',
    '<label class="hint" for="attach-suite">The test command, run as the suite</label>',
    '<input id="attach-suite" name="suite" type="text">',
    '<button type="button" id="attach-next" class="send">Next: read the board</button> <button type="button" id="attach-back-2" class="reply">Back</button>',
    '<p id="attach-refused-2" class="refused" role="alert" hidden></p>',
    '</div>',
    '<div id="attach-3" hidden>',
    "<p class=\"hint\">Before the first goal, Selfwind reads the repo's open issues once and sorts them. This groom comes in a later version; for now the repo starts with an empty board.</p>",
    '<div class="later">Open issues: later</div>',
    '<div class="later">Duplicates: later</div>',
    '<div class="later">Unclear: later</div>',
    '<button type="button" id="attach-go" class="send">Attach repo</button> <button type="button" id="attach-back-3" class="reply">Back</button>',
    '<p id="attach-refused-3" class="refused" role="alert" hidden></p>',
    '</div>',
    '</section>',
    '<div class="view">',
    '<main id="board"><p class="empty">Loading the board…</p></main>',
    '<aside id="plan" class="plan" aria-label="Plan"><p class="plan-label">Selected plan</p><button type="button" id="plan-close" class="reply" data-act="close" hidden>Close</button><div id="plan-body">Pick a card to see its plan here.</div><form id="reply-form" class="reply-box" hidden><label class="hint" for="reply-text">Add to this goal or plan, like a reply on a ticket.</label><textarea id="reply-text" name="text" rows="3"></textarea><div id="reply-thumbs" class="thumbs" hidden></div><button type="submit" class="send">Send</button><p class="refused" role="alert" hidden></p></form></aside>',
    '</div>',
    '<section id="intake-view" class="intake-view" aria-label="Intake" hidden>',
    '<div class="intake-now"><div class="intake-head"><span class="intake-title">Intake now</span><span class="progress">one at a time</span></div><div id="intake-now"></div></div>',
    '<div class="intake-wait"><div class="intake-head"><span class="intake-title">Intake waiting</span><span id="intake-waiting-count" class="progress">0</span></div><div id="intake-list"></div><div id="intake-failed"></div></div>',
    '</section>',
    '</div>',
    '<script>',
    SCRIPT + '\n' + LANGUAGE_SCRIPT,
    '</script>',
    '</body>',
    '</html>',
  ].join('\n');
}
