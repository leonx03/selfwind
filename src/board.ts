// The board: the page one daemon serves on 127.0.0.1, with the plans of every repo on the list in three lanes.
import { existsSync, readFileSync } from 'node:fs';
import os from 'node:os';
import { basename, join } from 'node:path';
import { goalFile } from './align.ts';
import type { Question } from './align.ts';
import { readIntakes } from './boardintake.ts';
import type { Intake } from './boardintake.ts';
import { endpointName, knock } from './endpoint.ts';
import { viewRepo } from './overview.ts';
import type { RepoView } from './overview.ts';
import { loadPlan } from './plan.ts';
import { readRepos, sameRepo } from './repos.ts';
import type { Repo } from './repos.ts';
import { branchName, git } from './tree.ts';

export type Lane = 'Needs answer' | 'Ready' | 'Building';
export const LANES: readonly Lane[] = ['Needs answer', 'Ready', 'Building'];
export interface Progress { done: number; total: number }
export interface Card { repo: string; id: string; state: Lane; title: string; note: string; questions: Question[]; progress: Progress | null; now: boolean }
export interface BoardRepo { path: string; name: string; problem: string | null }
export interface BoardData { builder: string | null; listError: string | null; repos: BoardRepo[]; cards: Card[]; intakes?: Intake[]; intakeError?: string | null }

const CHIPS = 5;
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

// The title of a plan: its `# ` line, else the start of its goal, else its id.
export function titleOf(root: string, id: string): string {
  const planPath = join(root, 'plans', `${id}.md`);
  if (existsSync(planPath)) {
    const line = readFileSync(planPath, 'utf8').split(/\r?\n/).find((l) => l.startsWith('# '));
    const title = line === undefined ? '' : line.slice(2).replace(/^Plan \S+: /, '').trim();
    if (title !== '') return title;
  }
  const goalPath = join(root, goalFile(id));
  if (existsSync(goalPath)) {
    let text = readFileSync(goalPath, 'utf8').replace(/\s+/g, ' ').trim();
    const cuts = [text.indexOf(': '), text.indexOf('. ')].filter((i) => i >= 0);
    if (cuts.length > 0) text = text.slice(0, Math.min(...cuts));
    if (text.length > TITLE_MAX) text = `${text.slice(0, TITLE_MAX - 1)}…`;
    if (text !== '') return text;
  }
  return id;
}

// The checkpoints of the plan file on the plan's branch: how many are done, and how many there are.
export function progressOf(root: string, id: string): Progress | null {
  let text: string;
  try {
    text = git(root, ['show', `${branchName(id)}:plans/${id}.md`]);
  } catch {
    return null;
  }
  try {
    const { plan, errors } = loadPlan(text);
    if (plan === null || errors.length > 0) return null;
    return { done: plan.checkpoints.filter((c) => c.status === 'done').length, total: plan.checkpoints.length };
  } catch {
    return null;
  }
}

// One card per plan of a repo. A card is `now` when the builder's line names its repo and plan.
export function cardsOf(view: RepoView, builder: string | null): Card[] {
  const m = builder === null ? null : BUILDER.exec(builder);
  return view.plans.map((p) => {
    const repo = view.repo.path;
    return {
      repo,
      id: p.id,
      state: p.state as Lane,
      title: titleOf(repo, p.id),
      note: p.note,
      questions: p.questions,
      progress: p.state === 'Building' ? progressOf(repo, p.id) : null,
      now: m !== null && sameRepo(m[1], repo) && m[2] === p.id,
    };
  });
}

// What the board shows, read from the home: the list, each repo, and the builder. It never knocks the daemon.
export async function boardData(home: string = os.homedir()): Promise<BoardData> {
  const builder = await knock(endpointName(home, 'worker'));
  let intakes: Intake[] = [];
  let intakeError: string | null = null;
  try {
    intakes = readIntakes(home);
  } catch (e) {
    intakeError = (e as Error).message;
  }
  let repos: Repo[];
  try {
    repos = readRepos(home);
  } catch (e) {
    return { builder, listError: (e as Error).message, repos: [], cards: [], intakes, intakeError };
  }
  const views = repos.map(viewRepo);
  const boardRepos: BoardRepo[] = views.map((v) => {
    let problem: string | null = null;
    if (v.error !== null) problem = `cannot read: ${v.error}`;
    else if (v.branch !== v.repo.branch) problem = `on ${v.branch}, ships to ${v.repo.branch}: the daemon skips this repo`;
    return { path: v.repo.path, name: basename(v.repo.path), problem };
  });
  const cards = views.flatMap((v) => cardsOf(v, builder));
  return { builder, listError: null, repos: boardRepos, cards, intakes, intakeError };
}

// The body of one direction, by its state: the controls the state allows.
function directionBody(d: Intake): string {
  if (d.state === 'reading') return '<p class="progress">Reading the repo for the direction. This takes minutes, and you can close the page.</p><button type="button" class="reply" data-act="drop">Cancel</button>';
  if (d.state === 'waiting') {
    const note = d.reason === null ? '' : `<p class="note">${escapeHtml(d.reason)}</p>`;
    return `<div class="direction-text">${escapeHtml(d.direction ?? '')}</div>${note}<div class="actions"><button type="button" class="new" data-act="yes">Yes, start it</button> <button type="button" class="reply" data-act="correct">Correct it</button> <button type="button" class="reply" data-act="drop">Cancel</button></div><form class="correct-form" hidden><textarea name="correction" rows="3" aria-label="Your correction"></textarea><button type="submit" class="send">Send</button> <button type="button" class="reply" data-act="correct-cancel">Cancel</button></form>`;
  }
  if (d.state === 'writing') return '<p class="progress">Writing the goals.</p>';
  if (d.state === 'started') return `<p class="progress">Started: ${escapeHtml(d.plans.join(', '))}. They wait in Ready.</p><button type="button" class="reply" data-act="drop">Close</button>`;
  return `<p class="note">${escapeHtml(d.reason ?? '')}</p><button type="button" class="reply" data-act="drop">Close</button>`;
}

// One direction of the new-goal section: its repo chip, its idea and its body.
function directionHtml(d: Intake, repos: BoardRepo[], chip: number): string {
  const listed = repos.find((r) => r.path === d.repo);
  const name = listed === undefined ? (d.repo.split(/[\\/]/).pop() ?? d.repo) : listed.name;
  return `<article class="direction" data-box data-intake="${escapeHtml(d.id)}" data-state="${escapeHtml(d.state)}"><p class="meta"><span class="chip chip-${chip}">${escapeHtml(name)}</span> <span class="id">${escapeHtml(d.id)}</span></p><p class="idea">${escapeHtml(d.idea)}</p>${directionBody(d)}<p class="refused" role="alert" hidden></p></article>`;
}

function link(path: string, name: string, current: boolean): string {
  const href = escapeHtml(`/?repo=${encodeURIComponent(path)}`);
  return `<a href="${href}" title="${escapeHtml(path)}"${current ? ' aria-current="page"' : ''}>${escapeHtml(name)}</a>`;
}

// The answer controls of one open question: Follow advice, and Answer with its form.
function answerControls(id: string): string {
  const q = escapeHtml(id);
  return `<dd class="answer" data-question="${q}"><button type="button" class="follow" data-act="follow">Follow advice</button> <button type="button" class="reply" data-act="open">Answer</button><form class="reply-form" hidden><textarea name="text" rows="3" aria-label="Your answer to ${q}"></textarea><button type="submit" class="send">Send</button> <button type="button" class="reply" data-act="cancel">Cancel</button></form><p class="refused" role="alert" hidden></p></dd>`;
}

function cardHtml(card: Card, chip: number): string {
  const parts: string[] = [];
  parts.push(`<p class="meta"><span class="chip chip-${chip}">${escapeHtml(basename(card.repo))}</span> <span class="id">${escapeHtml(card.id)}</span></p>`);
  parts.push(`<h3 class="title">${escapeHtml(card.title)}</h3>`);
  if (card.note !== '') parts.push(`<p class="note">${escapeHtml(card.note)}</p>`);
  if (card.state === 'Needs answer') {
    const items = card.questions.map((q) => `<dt>${escapeHtml(q.id)}: ${escapeHtml(q.question)}</dt><dd><span class="rec">Recommendation:</span> ${escapeHtml(q.recommendation)}</dd>${answerControls(q.id)}`);
    parts.push(`<dl class="questions">${items.join('')}</dl>`);
  }
  if (card.progress !== null) {
    const { done, total } = card.progress;
    const pct = total === 0 ? 0 : Math.round((done / total) * 100);
    parts.push(`<div class="bar" role="progressbar" aria-valuemin="0" aria-valuemax="${total}" aria-valuenow="${done}"><span style="width: ${pct}%"></span></div>`);
    parts.push(`<p class="progress">${done} of ${total} checkpoints done</p>`);
  }
  if (card.now) parts.push('<p class="progress">on the line now</p>');
  return `<article class="card" data-repo="${escapeHtml(card.repo)}" data-id="${escapeHtml(card.id)}" data-state="${escapeHtml(card.state)}">${parts.join('')}</article>`;
}

// The HTML fragment the page shows. A filter that names a listed repo shows only that repo.
export function boardHtml(data: BoardData, filter: string | null): string {
  const chosen = filter === null ? undefined : data.repos.find((r) => r.path === filter);
  const repos = chosen === undefined ? data.repos : [chosen];
  const cards = chosen === undefined ? data.cards : data.cards.filter((c) => c.repo === chosen.path);
  const index = (path: string): number => Math.max(0, data.repos.findIndex((r) => r.path === path));

  const out: string[] = [];
  const builder = data.builder === null ? 'builder: idle' : data.builder === '' ? 'builder: building' : `builder: building, ${data.builder}`;
  out.push(`<header class="top"><span class="dot"></span> <span>daemon: running</span> <span>${escapeHtml(builder)}</span></header>`);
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
    return `<section class="lane" data-lane="${lane}"><h2 class="head ${LANE_HEAD[lane]}"><span>${lane}</span> <span class="count">${shown.length}</span></h2>${body}${empty}</section>`;
  });
  const options = data.repos.map((r) => `<option value="${escapeHtml(r.path)}"${chosen !== undefined && r.path === chosen.path ? ' selected' : ''}>${escapeHtml(r.name)}</option>`).join('');
  const newGoal = `<div class="new-goal" data-box><button type="button" class="new" data-act="new-goal">+ New goal</button><form class="goal-form" hidden><select name="repo" aria-label="Repo">${options}</select><textarea name="idea" rows="4" aria-label="Your idea"></textarea><button type="submit" class="send">Show the direction</button> <button type="button" class="reply" data-act="new-cancel">Cancel</button></form><p class="refused" role="alert" hidden></p></div>`;
  const intakeError = data.intakeError ?? null;
  const problem = intakeError === null ? '' : `<p class="problem">cannot read the directions: ${escapeHtml(intakeError)}</p>`;
  const intakes = (data.intakes ?? []).filter((d) => chosen === undefined || d.repo === chosen.path);
  const directions = intakes.map((d) => directionHtml(d, data.repos, index(d.repo) % CHIPS)).join('');
  out.push(`<section class="intake" aria-label="New goal">${newGoal}${problem}${directions}</section>`);
  out.push(`<div class="lanes">${lanes.join('')}</div>`);
  return out.join('');
}

const CSS = [
  ':root { --ground: #1D1A3A; --card: #2C2856; --text: #FFF8EE; --muted: #CFC8E8; --coral: #FF8A65; --sky: #7FD8FF; --yellow: #FFD166; --green: #7BE495; }',
  'body { margin: 0; background: var(--ground); color: var(--text); font-family: \'Rubik\', system-ui, sans-serif; padding: 28px max(16px, 3vw) 48px; }',
  '.wrap { max-width: 1320px; margin: 0 auto; display: flex; flex-direction: column; gap: 24px; }',
  '.brand { font-size: 38px; font-weight: 800; letter-spacing: -0.02em; margin: 0; }',
  '.top { font-family: \'IBM Plex Mono\', ui-monospace, Consolas, monospace; background: var(--card); border: 3px solid var(--text); border-radius: 10px; padding: 8px 12px; font-size: 12px; display: flex; align-items: center; gap: 8px; }',
  '.dot { width: 10px; height: 10px; border-radius: 50%; background: var(--green); display: inline-block; }',
  '.repos { display: flex; flex-wrap: wrap; gap: 8px; }',
  '.repos a { font-family: \'IBM Plex Mono\', ui-monospace, Consolas, monospace; font-size: 13px; font-weight: 600; color: var(--text); background: transparent; border: 3px solid var(--text); border-radius: 999px; padding: 7px 14px; text-decoration: none; }',
  '.repos a[aria-current="page"] { background: var(--yellow); color: var(--ground); }',
  '.problem { color: var(--muted); font-size: 14px; margin: 0; }',
  '.lanes { display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 22px; align-items: start; }',
  '.lane { display: flex; flex-direction: column; gap: 16px; min-width: 0; }',
  '.head { display: flex; justify-content: space-between; border: 3px solid var(--text); border-radius: 10px; padding: 10px 14px; margin: 0; font-size: 15px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.06em; }',
  '.head-needs { background: var(--coral); color: var(--ground); }',
  '.head-ready { background: var(--card); }',
  '.head-building { background: var(--sky); color: var(--ground); }',
  '.count { font-family: \'IBM Plex Mono\', ui-monospace, Consolas, monospace; font-size: 14px; font-weight: 600; }',
  '.card { background: var(--card); border: 3px solid var(--text); border-radius: 10px; padding: 14px; display: flex; flex-direction: column; gap: 8px; box-shadow: 5px 5px 0 #0E0C24; }',
  '.card[data-state="Needs answer"] { box-shadow: 5px 5px 0 var(--coral); }',
  '.card[data-state="Building"] { box-shadow: 5px 5px 0 var(--sky); }',
  '.chip { font-family: \'IBM Plex Mono\', ui-monospace, Consolas, monospace; font-size: 11px; font-weight: 600; color: var(--ground); border-radius: 6px; padding: 2px 7px; }',
  '.chip-0 { background: #FFD166; }',
  '.chip-1 { background: #B9A8FF; }',
  '.chip-2 { background: #7BE495; }',
  '.chip-3 { background: #7FD8FF; }',
  '.chip-4 { background: #FF8A65; }',
  '.id { font-family: \'IBM Plex Mono\', ui-monospace, Consolas, monospace; font-size: 11px; color: var(--muted); }',
  '.title { font-size: 16px; font-weight: 800; line-height: 1.2; margin: 0; }',
  '.note, dd { color: var(--muted); }',
  'dt { font-size: 14px; }',
  'dd { font-size: 13px; margin: 0; }',
  '.rec { color: var(--yellow); font-weight: 600; }',
  '.bar { height: 12px; border: 3px solid var(--text); border-radius: 999px; background: var(--ground); overflow: hidden; }',
  '.bar span { display: block; height: 100%; background: var(--sky); }',
  '.progress { font-family: \'IBM Plex Mono\', ui-monospace, Consolas, monospace; font-size: 12px; margin: 0; }',
  '.empty { border: 3px dashed var(--muted); border-radius: 10px; padding: 18px; color: var(--muted); font-size: 14px; margin: 0; }',
  '.answer { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }',
  '.answer form { display: flex; flex-direction: column; gap: 8px; width: 100%; }',
  '.follow { background: var(--yellow); color: var(--ground); border: 3px solid var(--text); border-radius: 999px; padding: 6px 14px; font: inherit; font-weight: 800; box-shadow: 3px 3px 0 #0E0C24; cursor: pointer; }',
  '.reply, .send { background: transparent; color: var(--text); border: 3px solid var(--text); border-radius: 999px; padding: 6px 14px; font: inherit; font-weight: 600; cursor: pointer; }',
  '.send { background: var(--sky); color: var(--ground); }',
  'textarea { width: 100%; box-sizing: border-box; background: var(--ground); color: var(--text); border: 3px solid var(--text); border-radius: 10px; padding: 8px; font: inherit; }',
  'button:disabled { opacity: 0.5; cursor: default; }',
  '.refused { color: var(--coral); font-weight: 600; margin: 0; }',
  '.said { background: var(--card); border: 3px solid var(--green); border-radius: 10px; padding: 12px 18px; font-family: \'IBM Plex Mono\', ui-monospace, Consolas, monospace; white-space: pre-line; box-shadow: 5px 5px 0 #0E0C24; margin: 0; }',
  '.offline { background: var(--coral); color: var(--ground); border: 3px solid var(--text); border-radius: 10px; padding: 12px 18px; font-weight: 800; box-shadow: 5px 5px 0 #0E0C24; margin: 0; }',
  '.intake { display: flex; flex-direction: column; gap: 16px; }',
  '.new { background: var(--yellow); color: var(--ground); border: 3px solid var(--text); border-radius: 999px; padding: 6px 14px; font: inherit; font-weight: 800; box-shadow: 3px 3px 0 #0E0C24; cursor: pointer; }',
  '.goal-form, .correct-form { display: flex; flex-direction: column; gap: 8px; }',
  'select { background: var(--ground); color: var(--text); border: 3px solid var(--text); border-radius: 10px; padding: 8px; font: inherit; }',
  '.direction { background: var(--card); border: 3px solid var(--text); border-radius: 10px; padding: 14px; display: flex; flex-direction: column; gap: 8px; box-shadow: 5px 5px 0 var(--yellow); }',
  '.direction-text { white-space: pre-line; color: var(--text); }',
  '.actions { display: flex; flex-wrap: wrap; gap: 8px; }',
  '[hidden] { display: none !important; }',
  'a { color: var(--sky); }',
  ':focus-visible { outline: 3px solid var(--yellow); outline-offset: 2px; }',
].join('\n');

const SCRIPT = [
  "var board = document.getElementById('board');",
  "var offline = document.getElementById('offline');",
  "var said = document.getElementById('said');",
  "var token = document.querySelector('meta[name=\"selfwind-token\"]').getAttribute('content');",
  'var held = null;',
  "var events = new EventSource('/events' + location.search);",
  'events.onmessage = function (e) {',
  '  offline.hidden = true;',
  "  if (board.querySelector('form:not([hidden])')) held = e.data;",
  '  else board.innerHTML = e.data;',
  '};',
  'events.onerror = function () { offline.hidden = false; };',
  'function showHeld() {',
  '  if (held !== null) { board.innerHTML = held; held = null; }',
  '}',
  'function setButtons(dd, on) {',
  "  var buttons = dd.querySelectorAll('button');",
  '  for (var i = 0; i < buttons.length; i++) buttons[i].disabled = !on;',
  '}',
  'function send(path, body) {',
  "  return fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Selfwind-Token': token }, body: JSON.stringify(body) })",
  '    .then(function (r) { return r.json(); });',
  '}',
  'function post(dd, card, extra) {',
  "  var body = { repo: card.getAttribute('data-repo'), plan: card.getAttribute('data-id'), question: dd.getAttribute('data-question') };",
  '  for (var k in extra) body[k] = extra[k];',
  "  var form = dd.querySelector('form');",
  "  var refused = dd.querySelector('.refused');",
  '  refused.hidden = true;',
  '  setButtons(dd, false);',
  "  send('/answer', body)",
  '    .then(function (reply) {',
  '      if (reply.ok) {',
  "        said.textContent = [reply.said].concat(reply.steps).join('\\n');",
  '        said.hidden = false;',
  '        form.hidden = true;',
  '        showHeld();',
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
  'function boxPost(box, path, body) {',
  "  var refused = box.querySelector('.refused');",
  '  refused.hidden = true;',
  '  setButtons(box, false);',
  '  send(path, body)',
  '    .then(function (reply) {',
  '      if (reply.ok) {',
  '        said.textContent = reply.said;',
  '        said.hidden = false;',
  "        var form = box.querySelector('form');",
  '        if (form !== null) form.hidden = true;',
  '        showHeld();',
  '      } else {',
  '        refused.textContent = reply.reason;',
  '        refused.hidden = false;',
  '        setButtons(box, true);',
  '      }',
  '    }, function () {',
  "      refused.textContent = 'The board cannot reach the daemon.';",
  '      refused.hidden = false;',
  '      setButtons(box, true);',
  '    });',
  '}',
  'function intakeClick(act, box) {',
  "  var id = box.getAttribute('data-intake');",
  "  if (act === 'new-goal' || act === 'correct') { box.querySelector('form').hidden = false; box.querySelector('textarea').focus(); }",
  "  else if (act === 'new-cancel' || act === 'correct-cancel') { box.querySelector('form').hidden = true; box.querySelector('textarea').value = ''; showHeld(); }",
  "  else if (act === 'yes') boxPost(box, '/intake/reply', { id: id, yes: true });",
  "  else if (act === 'drop') boxPost(box, '/intake/cancel', { id: id });",
  '}',
  "board.addEventListener('click', function (e) {",
  "  var btn = e.target.closest('button[data-act]');",
  '  if (btn === null) return;',
  "  var act = btn.getAttribute('data-act');",
  "  var dd = e.target.closest('[data-question]');",
  "  var card = e.target.closest('article.card');",
  "  if (act === 'follow') post(dd, card, { accept: true });",
  "  else if (act === 'open') { dd.querySelector('form').hidden = false; dd.querySelector('textarea').focus(); }",
  "  else if (act === 'cancel') { dd.querySelector('form').hidden = true; dd.querySelector('textarea').value = ''; showHeld(); }",
  "  else intakeClick(act, e.target.closest('[data-box]'));",
  '});',
  "board.addEventListener('submit', function (e) {",
  '  e.preventDefault();',
  "  var dd = e.target.closest('[data-question]');",
  '  if (dd !== null) {',
  "    post(dd, e.target.closest('article.card'), { text: dd.querySelector('textarea').value });",
  '    return;',
  '  }',
  "  var box = e.target.closest('[data-box]');",
  "  var id = box.getAttribute('data-intake');",
  "  if (id !== null) boxPost(box, '/intake/reply', { id: id, correction: box.querySelector('textarea').value });",
  "  else boxPost(box, '/intake', { repo: box.querySelector('select').value, idea: box.querySelector('textarea').value });",
  '});',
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
    '<h1 class="brand">selfwind</h1>',
    '<p id="offline" class="offline" role="alert" hidden>The board cannot reach the daemon. It shows what it last got and comes back by itself when the daemon runs again.</p>',
    '<div id="said" class="said" role="status" hidden></div>',
    '<main id="board"><p class="empty">Loading the board…</p></main>',
    '</div>',
    '<script>',
    SCRIPT,
    '</script>',
    '</body>',
    '</html>',
  ].join('\n');
}
