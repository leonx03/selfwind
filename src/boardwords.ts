// The board's language: the word lists, the setting file it reads and writes, and the browser script that applies the words.

import { mkdir, rename, rm, writeFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import os from 'node:os';
import { join } from 'node:path';

export const NATIVE = { en: 'English', nl: 'Nederlands' } as const;
export type Language = keyof typeof NATIVE;

export function languageFile(home: string = os.homedir()): string {
  return join(home, '.selfwind', 'language.json');
}

const NL_WORDS: Record<string, string> = {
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

  'Selfwind board': 'Selfwind-bord',
  'daemon running': 'daemon draait',
  'daemon running · build {n}/1': 'daemon draait · bouw {n}/1',
  'daemon not reachable': 'daemon niet bereikbaar',
  'Views': 'Weergaven',
  'waits for your yes': 'wacht op je ja',
  'The board cannot reach the daemon. It shows what it last got and comes back by itself when the daemon runs again.':
    'Het bord kan de daemon niet bereiken. Het toont wat het het laatst kreeg en komt vanzelf terug wanneer de daemon weer draait.',
  'The board cannot reach the daemon.': 'Het bord kan de daemon niet bereiken.',
  'New goal': 'Nieuw doel',
  'Your idea or the bug, in a few words.': 'Je idee of de bug, in een paar woorden.',
  'Show the direction': 'Toon de richting',
  'Add a repo': 'Een repo toevoegen',
  'The folder of the repo on this PC': 'De map van de repo op deze pc',
  'Check the repo': 'Controleer de repo',
  'What Selfwind found, and what it will add:': 'Wat Selfwind vond, en wat het gaat toevoegen:',
  'What Selfwind found in {root}, and what it will add:': 'Wat Selfwind vond in {root}, en wat het gaat toevoegen:',
  'The test command, run as the suite': 'Het testcommando, uitgevoerd als de suite',
  'Next: read the board': 'Volgende: lees het bord',
  'Back': 'Terug',
  'Before the first goal, Selfwind reads the repo\'s open issues once and sorts them. This groom comes in a later version; for now the repo starts with an empty board.':
    'Voor het eerste doel leest Selfwind één keer de open issues van de repo en sorteert ze. Deze groom komt in een latere versie; voorlopig begint de repo met een leeg bord.',
  'Open issues: later': 'Open issues: later',
  'Duplicates: later': 'Duplicaten: later',
  'Unclear: later': 'Onduidelijk: later',
  'Attach repo': 'Repo koppelen',
  'A git repository on branch {branch}, with no remote': 'Een git-repository op branch {branch}, zonder remote',
  'A git repository on branch {branch}, with the remote {remote}': 'Een git-repository op branch {branch}, met de remote {remote}',
  'No test command found: type the one that runs your whole suite': 'Geen testcommando gevonden: typ het commando dat je hele suite draait',
  'Test command from {from}: {suite}, used as the suite': 'Testcommando uit {from}: {suite}, gebruikt als de suite',
  'Everything Selfwind needs is already there: nothing to commit': 'Alles wat Selfwind nodig heeft is er al: niets om te committen',
  'selfwind.config.json with that suite': 'selfwind.config.json met die suite',
  '.selfwind/ as a line in .gitignore': '.selfwind/ als regel in .gitignore',
  'A Selfwind section in AGENTS.md': 'Een Selfwind-sectie in AGENTS.md',
  'Loading the board…': 'Het bord laden…',
  'Selected plan': 'Gekozen plan',
  'Pick a card to see its plan here.': 'Kies een kaart om het plan hier te zien.',
  'Loading the plan…': 'Het plan laden…',
  'Add to this goal or plan, like a reply on a ticket.': 'Voeg toe aan dit doel of plan, zoals een reactie op een ticket.',
  'Remove image {n}': 'Verwijder afbeelding {n}',
  'Only png, jpeg or webp images.': 'Alleen png-, jpeg- of webp-afbeeldingen.',
  'An image is at most 5 MB.': 'Een afbeelding is maximaal 5 MB.',
  'At most 5 images per message.': 'Maximaal 5 afbeeldingen per bericht.',

  'Intake now': 'Intake nu',
  'one at a time': 'één tegelijk',
  'Intake waiting': 'Intake wacht',
  'waiting for your yes': 'wacht op je ja',
  'What changes': 'Wat verandert',
  'Done when': 'Klaar als',
  'Open points · the planner decides, unless you pick': 'Open punten · de planner beslist, tenzij jij kiest',
  'Evidence': 'Bewijs',
  'Parts': 'Onderdelen',
  'The intake reads the repo. This takes minutes; you can close the page and come back.':
    'De intake leest de repo. Dit duurt minuten; je mag de pagina sluiten en later terugkomen.',
  'Your correction': 'Je correctie',
  'Writing the goals…': 'De doelen schrijven…',
  'failed': 'mislukt',
  'No intake runs. Add a goal to start one.': 'Er draait geen intake. Voeg een doel toe om er een te starten.',
  'Nothing waits. A new goal starts at once.': 'Er wacht niets. Een nieuw doel start meteen.',

  'no repos on the list: add one with selfwind repos add': 'geen repos in de lijst: voeg er een toe met selfwind repos add',
  'on the line now': 'nu op de lijn',
  'Your answer to {id}': 'Jouw antwoord op {id}',
  'Seats': 'Plekken',
  'not read yet': 'nog niet gelezen',
  'limited until {when}': 'beperkt tot {when}',
  'Logging a seat in from here comes later. The board keeps the seat\'s name, never its token.':
    'Een plek hier aanmelden komt later. Het bord bewaart de naam van de plek, nooit het token.',
  'suite red': 'suite rood',
  'review failed': 'review mislukt',
  'limit': 'limiet',
  'manual action': 'handmatige actie',
  'stopped': 'gestopt',

  'Replies': 'Reacties',
  'Show plan': 'Toon plan',
  'Full log': 'Volledig logboek',
  'merge pending': 'samenvoegen open',
  'Images of the goal': 'Afbeeldingen van het doel',
  '{when} UTC · waiting for the lead': '{when} UTC · wacht op de lead',
  '{when} UTC · read by the lead': '{when} UTC · gelezen door de lead',
  'The wall time of its sessions added up. Sessions that ran side by side each count.':
    'De wandtijd van de sessies bij elkaar opgeteld. Sessies die naast elkaar liepen tellen elk mee.',
  'wall clock in sessions': 'wandklok in sessies',
  'human touches': 'menselijke aanrakingen',
  'sessions': 'sessies',
  'No numbers yet: the ledger has no line for this plan.': 'Nog geen cijfers: het grootboek heeft geen regel voor dit plan.',
  'no plan and no goal file': 'geen plan en geen doelbestand',
};

export const WORDS: Partial<Record<Language, Record<string, string>>> = { nl: NL_WORDS };

export function wordsFor(language: Language): Record<string, string> {
  return WORDS[language] ?? {};
}

function isLanguage(value: unknown): value is Language {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(NATIVE, value);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function boardLanguage(home: string = os.homedir()): Language {
  try {
    const parsed: unknown = JSON.parse(readFileSync(languageFile(home), 'utf8'));
    if (isPlainObject(parsed) && isLanguage(parsed.language)) return parsed.language;
  } catch {
    // no file, or a file that does not read: English
  }
  return 'en';
}

export function languageMark(language: Language): string {
  return `<p data-lang="${language}" hidden></p>`;
}

export async function languageRoute(
  home: string,
  body: unknown,
): Promise<{ ok: true } | { ok: false; reason: string }> {
  const refuse = { ok: false as const, reason: `language must be one of ${Object.keys(NATIVE).join(', ')}` };
  if (!isPlainObject(body)) return refuse;
  const keys = Object.keys(body);
  if (keys.length !== 1 || keys[0] !== 'language') return refuse;
  const language = body.language;
  if (!isLanguage(language)) return refuse;
  const file = languageFile(home);
  const temp = `${file}.${process.pid}.tmp`;
  try {
    await mkdir(join(home, '.selfwind'), { recursive: true });
    await writeFile(temp, JSON.stringify({ language }) + '\n');
    await rename(temp, file);
    return { ok: true };
  } catch (error) {
    await rm(temp, { force: true }).catch(() => undefined);
    return { ok: false, reason: error instanceof Error ? error.message : String(error) };
  }
}

// Browser code, appended after SCRIPT in the same <script>. Plain ES5 style. It adds four top-level names.
export const LANGUAGE_SCRIPT = String.raw`
var AGENT = 'pre, code, .md, .title, .plan-title, .note, .questions dt, .direction, .dir-title, .dir-summary, .dir-q, .dir-in, .dir-out, .dir-check, .dir-parts, .dir-refs, .dir-box, .intake-idea, .wait-idea, .failed-idea, .failed-reason, .reply-text, .log-text, .fail';
var SKIP = 'textarea, input, select, ' + AGENT;
function translateText(words, text) {
  var lead = /^\s*/.exec(text)[0];
  var core = text.slice(lead.length).replace(/\s+$/, '');
  var tail = text.slice(lead.length + core.length);
  var found = null;
  if (core === '') return null;
  if (Object.prototype.hasOwnProperty.call(words, core)) {
    found = words[core];
  } else {
    var keys = Object.keys(words);
    for (var i = 0; i < keys.length && found === null; i++) found = fillWords(words, keys[i], core);
  }
  return found === null ? null : lead + found + tail;
  function fillWords(words, key, core) {
    var parts = key.split(/\{([a-z]+)\}/);
    if (parts.length === 1) return null;
    var names = [];
    var pattern = '';
    for (var p = 0; p < parts.length; p++) {
      if (p % 2 === 0) pattern += parts[p].replace(/[.*+?^$|(){}\[\]\\\/]/g, '\\$&');
      else { pattern += '([\\s\\S]+?)'; names.push(parts[p]); }
    }
    var m = new RegExp('^' + pattern + '$').exec(core);
    if (m === null) return null;
    var filled = {};
    for (var j = 0; j < names.length; j++) filled[names[j]] = m[j + 1];
    return words[key].replace(/\{([a-z]+)\}/g, function (all, name) {
      return Object.prototype.hasOwnProperty.call(filled, name) ? filled[name] : all;
    });
  }
}
function translateTree(words, node) {
  if (node.nodeType === 3) {
    var parent = node.parentElement;
    if (parent && parent.closest(SKIP) !== null) return;
    var text = translateText(words, node.data);
    if (text !== null) node.data = text;
    return;
  }
  if (node.nodeType === 1 && node.closest(AGENT) === null) {
    var names = ['aria-label', 'title'];
    for (var a = 0; a < names.length; a++) {
      var value = node.getAttribute(names[a]);
      if (value === null || value === undefined) continue;
      var translated = translateText(words, value);
      if (translated !== null) node.setAttribute(names[a], translated);
    }
  }
  var kids = node.childNodes || [];
  for (var k = 0; k < kids.length; k++) translateTree(words, kids[k]);
}
(function () {
  var picker = document.getElementById('language');
  if (picker === null) return;
  var meta = document.querySelector('meta[name="selfwind-words"]');
  var words = meta === null ? {} : JSON.parse(meta.getAttribute('content'));
  translateTree(words, document.body);
  var title = translateText(words, document.title);
  if (title !== null) document.title = title;
  var observer = new MutationObserver(function (records) {
    for (var i = 0; i < records.length; i++) {
      var record = records[i];
      if (record.type === 'childList') {
        for (var j = 0; j < record.addedNodes.length; j++) translateTree(words, record.addedNodes[j]);
      } else if (record.type === 'characterData') {
        translateTree(words, record.target);
      }
    }
    var fragment = document.querySelector('#board [data-lang]');
    if (fragment !== null && fragment.getAttribute('data-lang') !== document.documentElement.lang) location.reload();
  });
  observer.observe(document.body, { childList: true, subtree: true, characterData: true });
  picker.addEventListener('click', function (e) {
    var button = e.target.closest('button[data-language]');
    if (button === null) return;
    postJson('/language', { language: button.getAttribute('data-language') }).then(function (reply) {
      if (reply.ok) { location.reload(); return; }
      said.textContent = reply.reason;
      said.hidden = false;
    }, function () {
      said.textContent = 'The board cannot reach the daemon.';
      said.hidden = false;
    });
  });
})();
`;
