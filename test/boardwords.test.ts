import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import {
  LANGUAGE_SCRIPT,
  NATIVE,
  boardLanguage,
  languageFile,
  languageRoute,
  wordsFor,
} from '../src/boardwords.ts';

const FIRST: Record<string, string> = {
  'Needs answer': 'Wacht op antwoord',
  'Ready': 'Klaar',
  'Building': 'Bouwen',
  'Shipped': 'Geleverd',
  'Follow advice': 'Advies volgen',
  'Answer': 'Antwoorden',
  'Send': 'Versturen',
  'Cancel': 'Annuleren',
  'Advice:': 'Advies:',
  '+ New goal': '+ Nieuw doel',
  '+ Add repo': '+ Repo toevoegen',
  'All repos': 'Alle repos',
  'Board': 'Bord',
  'Close': 'Sluiten',
  'Yes, start it': 'Ja, start het',
  'Correct it': 'Verbeteren',
  'Retry': 'Opnieuw',
  'Remove': 'Verwijderen',
  'Language': 'Taal',
  'Nothing waits for you. The line runs.': 'Er wacht niets op je. De lijn loopt.',
  '{done} of {total} checkpoints done': '{done} van {total} checkpoints klaar',
  '1 at a time · {count}': '1 tegelijk · {count}',
  'step {n} of 3': 'stap {n} van 3',
  'Your idea: “{idea}”': 'Jouw idee: “{idea}”',
};

const SECOND = [
  'Selfwind board', 'daemon running', 'daemon running · build {n}/1', 'daemon not reachable', 'Views',
  'waits for your yes',
  'The board cannot reach the daemon. It shows what it last got and comes back by itself when the daemon runs again.',
  'The board cannot reach the daemon.', 'New goal', 'Your idea or the bug, in a few words.', 'Show the direction',
  'Add a repo', 'The folder of the repo on this PC', 'Check the repo',
  'What Selfwind found, and what it will add:', 'What Selfwind found in {root}, and what it will add:',
  'The test command, run as the suite', 'Next: read the board', 'Back',
  'Before the first goal, Selfwind reads the repo\'s open issues once and sorts them. This groom comes in a later version; for now the repo starts with an empty board.',
  'Open issues: later', 'Duplicates: later', 'Unclear: later', 'Attach repo',
  'A git repository on branch {branch}, with no remote', 'A git repository on branch {branch}, with the remote {remote}',
  'No test command found: type the one that runs your whole suite', 'Test command from {from}: {suite}, used as the suite',
  'Everything Selfwind needs is already there: nothing to commit', 'selfwind.config.json with that suite',
  '.selfwind/ as a line in .gitignore', 'A Selfwind section in AGENTS.md', 'Loading the board…', 'Selected plan',
  'Pick a card to see its plan here.', 'Loading the plan…',
  'Add to this goal or plan, like a reply on a ticket.', 'Remove image {n}', 'Only png, jpeg or webp images.',
  'An image is at most 5 MB.', 'At most 5 images per message.',
  'Intake now', 'one at a time', 'Intake waiting', 'waiting for your yes', 'What changes', 'Done when',
  'Open points · the planner decides, unless you pick', 'Evidence', 'Parts',
  'The intake reads the repo. This takes minutes; you can close the page and come back.',
  'Your correction', 'Writing the goals…', 'failed', 'No intake runs. Add a goal to start one.',
  'Nothing waits. A new goal starts at once.',
  'no repos on the list: add one with selfwind repos add', 'on the line now', 'Your answer to {id}', 'Seats',
  'not read yet', 'limited until {when}',
  'Logging a seat in from here comes later. The board keeps the seat\'s name, never its token.',
  'suite red', 'review failed', 'limit', 'manual action', 'stopped',
  'Replies', 'Show plan', 'Full log', 'merge pending', 'Images of the goal', '{when} UTC · waiting for the lead',
  '{when} UTC · read by the lead',
  'The wall time of its sessions added up. Sessions that ran side by side each count.',
  'wall clock in sessions', 'human touches', 'sessions', 'No numbers yet: the ledger has no line for this plan.',
  'no plan and no goal file',
];

function placeholders(text: string): string[] {
  return [...text.matchAll(/\{([a-z]+)\}/g)].map((m) => m[1]).sort();
}

// A fake element: enough of the DOM for the script. closest() matches the simple selectors used here.
type Fake = {
  nodeType: number;
  tagName: string;
  classes: string[];
  attrs: Record<string, string>;
  childNodes: Fake[];
  parentElement: Fake | null;
  data?: string;
  setCalls: string[];
  getAttribute(name: string): string | null;
  setAttribute(name: string, value: string): void;
  closest(selector: string): Fake | null;
};

function simpleMatch(node: Fake, token: string): boolean {
  const m = /^([a-z0-9]*)((?:\.[\w-]+)*)$/.exec(token);
  if (m === null) return false;
  if (m[1] !== '' && node.tagName !== m[1]) return false;
  const classes = m[2].split('.').filter(Boolean);
  return classes.every((c) => node.classes.includes(c));
}

function compoundMatch(node: Fake, part: string): boolean {
  const tokens = part.trim().split(/\s+/);
  let index = tokens.length - 1;
  if (!simpleMatch(node, tokens[index])) return false;
  let cur = node.parentElement;
  for (index--; index >= 0; index--) {
    while (cur && !simpleMatch(cur, tokens[index])) cur = cur.parentElement;
    if (!cur) return false;
    cur = cur.parentElement;
  }
  return true;
}

function el(tag: string, attrs: Record<string, string> = {}, kids: Fake[] = []): Fake {
  const classes = (attrs.class ?? '').split(' ').filter(Boolean);
  const node: Fake = {
    nodeType: 1,
    tagName: tag,
    classes,
    attrs: { ...attrs },
    childNodes: [],
    parentElement: null,
    setCalls: [],
    getAttribute(name) {
      return Object.prototype.hasOwnProperty.call(this.attrs, name) ? this.attrs[name] : null;
    },
    setAttribute(name, value) {
      this.setCalls.push(name);
      this.attrs[name] = value;
    },
    closest(selector) {
      const parts = selector.split(',').map((p) => p.trim());
      for (let cur: Fake | null = this; cur; cur = cur.parentElement) {
        if (parts.some((p) => compoundMatch(cur as Fake, p))) return cur;
      }
      return null;
    },
  };
  for (const kid of kids) append(node, kid);
  return node;
}

function text(data: string): Fake {
  return {
    nodeType: 3,
    tagName: '',
    classes: [],
    attrs: {},
    childNodes: [],
    parentElement: null,
    data,
    setCalls: [],
    getAttribute: () => null,
    setAttribute: () => undefined,
    closest: () => null,
  };
}

function append(parent: Fake, child: Fake): void {
  child.parentElement = parent;
  parent.childNodes.push(child);
}

function freshHome(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'boardwords-'));
}

function runScript(context: Record<string, unknown>): Record<string, any> {
  vm.runInNewContext(LANGUAGE_SCRIPT, context);
  return context;
}

test('board words nl: the Dutch list has every listed key with its placeholders, and English has no list', () => {
  const nl = wordsFor('nl');
  for (const [key, value] of Object.entries(FIRST)) assert.equal(nl[key], value, key);
  assert.equal(nl['Ready'], 'Klaar');
  assert.equal(nl['Building'], 'Bouwen');
  assert.equal(nl['Shipped'], 'Geleverd');
  for (const key of SECOND) {
    assert.ok(Object.prototype.hasOwnProperty.call(nl, key), `missing ${key}`);
    assert.ok(nl[key].length > 0, `empty ${key}`);
  }
  for (const [key, value] of Object.entries(nl)) {
    assert.deepEqual(placeholders(value), placeholders(key), key);
  }
  assert.deepEqual(wordsFor('en'), {});
  assert.deepEqual(Object.keys(NATIVE).sort(), ['en', 'nl']);
});

test('board words text: translateText translates exact and placeholder texts, keeps the spaces, and gives null for an unknown text', () => {
  const context = runScript({ document: { getElementById: () => null } });
  const tr = (words: Record<string, string>, t: string) => context.translateText(words, t);
  const nl = wordsFor('nl');
  assert.equal(tr(nl, ' Ready '), ' Klaar ');
  assert.equal(tr(nl, '2 of 3 checkpoints done'), '2 van 3 checkpoints klaar');
  assert.equal(tr(nl, 'Your idea: “Add a thing”'), 'Jouw idee: “Add a thing”');
  assert.equal(tr(nl, 'Your idea: “Line one\nLine two”'), 'Jouw idee: “Line one\nLine two”');
  assert.equal(tr(nl, 'Something else'), null);
  assert.equal(tr({}, 'Ready'), null);
  assert.equal(tr({ '{n} items': '{n} stuks', '3 items': 'drie' }, '3 items'), 'drie');
  assert.equal(tr({ '{n} items': '{n} stuks', '3 items': 'drie' }, '4 items'), '4 stuks');
  assert.equal(tr({ 'a.c {n}': 'x {n}' }, 'a.c 1'), 'x 1');
  assert.equal(tr({ 'a.c {n}': 'x {n}' }, 'abc 1'), null);
});

test('board words quiet: on a page without the picker the script defines its four names and starts nothing', () => {
  const counts = { query: 0, observer: 0, reload: 0, post: 0 };
  const context: Record<string, any> = {
    document: {
      title: 'Selfwind board',
      getElementById: () => null,
      querySelector: () => {
        counts.query++;
        return null;
      },
    },
    MutationObserver: function () {
      counts.observer++;
    },
    location: {
      reload: () => {
        counts.reload++;
      },
    },
    postJson: () => {
      counts.post++;
      return Promise.resolve({});
    },
  };
  const before = Object.keys(context);
  runScript(context);
  const added = Object.keys(context).filter((k) => !before.includes(k)).sort();
  assert.deepEqual(added, ['AGENT', 'SKIP', 'translateText', 'translateTree']);
  assert.deepEqual(counts, { query: 0, observer: 0, reload: 0, post: 0 });
  assert.equal(context.document.title, 'Selfwind board');
});

test('board words skip: translateTree translates labels and their aria-label and title, and leaves agent text, control text and other attributes alone', () => {
  const context = runScript({ document: { getElementById: () => null } });
  const words = wordsFor('nl');
  const all: Fake[] = [];
  const track = (node: Fake): Fake => {
    all.push(node);
    return node;
  };

  const body = track(el('body'));
  const button = track(el('button'));
  append(button, text('Follow advice'));
  append(body, button);
  const other = track(el('button'));
  append(other, text('Something else'));
  append(body, other);
  const title = track(el('h3', { class: 'title' }));
  append(title, text('Ready'));
  append(body, title);
  const section = track(el('section', { 'aria-label': 'Language' }));
  append(body, section);
  const dt = track(el('dt', { title: 'Ready' }));
  append(body, dt);
  const textarea = track(el('textarea', { 'aria-label': 'Your answer to q1' }));
  append(textarea, text('Ready'));
  append(body, textarea);
  const md = track(el('div', { class: 'md' }));
  const mdP = track(el('p', { title: 'Ready', 'aria-label': 'Ready' }));
  append(md, mdP);
  append(body, md);
  const article = track(el('article', { 'data-state': 'Ready', 'data-lane': 'Ready', title: 'Ready' }));
  append(body, article);
  const p = track(el('p', { 'aria-label': 'Something else' }));
  append(body, p);

  context.translateTree(words, body);
  assert.equal(button.childNodes[0].data, 'Advies volgen');
  assert.equal(other.childNodes[0].data, 'Something else');
  assert.equal(title.childNodes[0].data, 'Ready');
  assert.equal(section.getAttribute('aria-label'), 'Taal');
  assert.equal(dt.getAttribute('title'), 'Klaar');
  const expected = context.translateText(words, 'Your answer to q1');
  assert.notEqual(expected, null);
  assert.equal(textarea.getAttribute('aria-label'), expected);
  assert.equal(textarea.childNodes[0].data, 'Ready');
  assert.equal(mdP.getAttribute('title'), 'Ready');
  assert.equal(mdP.getAttribute('aria-label'), 'Ready');
  assert.equal(article.getAttribute('data-state'), 'Ready');
  assert.equal(article.getAttribute('data-lane'), 'Ready');
  assert.equal(article.getAttribute('title'), 'Klaar');
  assert.equal(p.getAttribute('aria-label'), 'Something else');
  assert.deepEqual(p.setCalls, []);
  const names = new Set(all.flatMap((node) => node.setCalls));
  for (const name of names) assert.ok(['aria-label', 'title'].includes(name), name);

  const lone = text('Ready');
  const lonelyButton = el('button');
  append(lonelyButton, lone);
  context.translateTree(words, lone);
  assert.equal(lone.data, 'Klaar');
});

test('board words script: the start translates the page and its title, the observer translates what comes later, the picker posts the language and reloads, and a fragment in another language reloads the page', async () => {
  const words = wordsFor('nl');
  const observed: { target: unknown; options: unknown }[] = [];
  let observerCallback: ((records: unknown[]) => void) | undefined;
  class FakeObserver {
    constructor(cb: (records: unknown[]) => void) {
      observerCallback = cb;
    }
    observe(target: unknown, options: unknown) {
      observed.push({ target, options });
    }
  }
  const picker = el('div', { id: 'language' });
  let listener: ((e: { target: Fake }) => void) | undefined;
  (picker as unknown as { addEventListener: unknown }).addEventListener = (_: string, fn: (e: { target: Fake }) => void) => {
    listener = fn;
  };
  const meta = el('meta', { name: 'selfwind-words', content: JSON.stringify(words) });
  const body = el('body');
  const button = el('button');
  append(button, text('Ready'));
  append(body, button);
  let fragment: Fake | null = null;
  const said: Record<string, unknown> = { textContent: '', hidden: true };
  const posts: { path: string; body: unknown }[] = [];
  let reloads = 0;
  let nextReply: Promise<unknown> = Promise.resolve({ ok: true });
  const context = {
    document: {
      title: 'Selfwind board',
      body,
      documentElement: { lang: 'nl' },
      getElementById: (id: string) => (id === 'language' ? picker : id === 'said' ? said : null),
      querySelector: (sel: string) => {
        if (sel === 'meta[name="selfwind-words"]') return meta;
        if (sel === '#board [data-lang]') return fragment;
        return null;
      },
    },
    MutationObserver: FakeObserver,
    location: {
      reload: () => {
        reloads++;
      },
    },
    postJson: (path: string, body: unknown) => {
      posts.push({ path, body });
      return nextReply;
    },
    said,
  };
  runScript(context);
  const settle = () => new Promise((resolve) => setImmediate(resolve));

  assert.equal(button.childNodes[0].data, 'Klaar');
  assert.equal(context.document.title, words['Selfwind board']);
  assert.equal(observed.length, 1);
  assert.equal(observed[0].target, body);
  assert.deepEqual({ ...(observed[0].options as object) }, { childList: true, subtree: true, characterData: true });

  const sendButton = el('button');
  append(sendButton, text('Send'));
  observerCallback?.([{ type: 'childList', addedNodes: [sendButton] }]);
  assert.equal(sendButton.childNodes[0].data, 'Versturen');

  const cancelP = el('p');
  const cancelText = text('Cancel');
  append(cancelP, cancelText);
  observerCallback?.([{ type: 'characterData', target: cancelText, addedNodes: [] }]);
  assert.equal(cancelText.data, 'Annuleren');

  const nlButton = el('button', { 'data-language': 'nl' });
  listener?.({ target: { closest: (sel: string) => (sel === 'button[data-language]' ? nlButton : null) } as unknown as Fake } as never);
  await settle();
  assert.deepEqual(JSON.parse(JSON.stringify(posts)), [{ path: '/language', body: { language: 'nl' } }]);
  assert.equal(reloads, 1);

  const none = { closest: () => null } as unknown as Fake;
  listener?.({ target: none } as never);
  await settle();
  assert.equal(posts.length, 1);

  nextReply = Promise.resolve({ ok: false, reason: 'no' });
  listener?.({ target: { closest: () => nlButton } as unknown as Fake } as never);
  await settle();
  assert.equal(said.textContent, 'no');
  assert.equal(said.hidden, false);
  assert.equal(reloads, 1);

  nextReply = Promise.reject(new Error('down'));
  listener?.({ target: { closest: () => nlButton } as unknown as Fake } as never);
  await settle();
  assert.equal(said.textContent, 'The board cannot reach the daemon.');
  assert.equal(said.hidden, false);
  assert.equal(reloads, 1);

  fragment = el('div', { 'data-lang': 'en' });
  observerCallback?.([]);
  assert.equal(reloads, 2);
  fragment = el('div', { 'data-lang': 'nl' });
  observerCallback?.([]);
  assert.equal(reloads, 2);
  fragment = null;
  observerCallback?.([]);
  assert.equal(reloads, 2);
});

test('board words route: languageRoute writes a known language to the home\'s setting file and refuses anything else with its reason', async () => {
  const home = freshHome();
  const refusal = { ok: false, reason: 'language must be one of en, nl' };
  try {
    assert.equal(boardLanguage(home), 'en');

    assert.deepEqual(await languageRoute(home, { language: 'nl' }), { ok: true });
    assert.equal(fs.readFileSync(languageFile(home), 'utf8'), '{"language":"nl"}\n');
    const dir = path.join(home, '.selfwind');
    assert.deepEqual(fs.readdirSync(dir).filter((f) => f.endsWith('.tmp')), []);
    assert.equal(boardLanguage(home), 'nl');

    for (const body of [{ language: 'de' }, { language: 'nl', x: 1 }, {}, [], 'nl', null]) {
      assert.deepEqual(await languageRoute(home, body), refusal, JSON.stringify(body));
    }
    assert.equal(fs.readFileSync(languageFile(home), 'utf8'), '{"language":"nl"}\n');

    assert.deepEqual(await languageRoute(home, { language: 'en' }), { ok: true });
    assert.equal(fs.readFileSync(languageFile(home), 'utf8'), '{"language":"en"}\n');
    assert.equal(boardLanguage(home), 'en');

    for (const content of ['{"language":"de"}', 'not json', '["nl"]']) {
      fs.writeFileSync(languageFile(home), content);
      assert.equal(boardLanguage(home), 'en', content);
    }
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }

  const home2 = freshHome();
  try {
    fs.writeFileSync(path.join(home2, '.selfwind'), 'x');
    const result = await languageRoute(home2, { language: 'nl' });
    assert.equal(result.ok, false);
    assert.ok(!result.ok && result.reason.length > 0);
  } finally {
    fs.rmSync(home2, { recursive: true, force: true });
  }
});
