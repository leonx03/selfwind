import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const readme = readFileSync(new URL('../docs/commands.md', import.meta.url), 'utf8')
  .replace(/\r\n/g, '\n')
  .split('\n');

const START = '- `selfwind start "<goal>"` writes a goal down for the queue and starts nothing itself. `selfwind queue` plans the goal, builds it, merges it and releases it.';
const QUEUE = '- `selfwind queue` carries every plan that is ready, one after the other, and plans a goal that has no plan yet. `selfwind start` and `selfwind answer` leave the building to it. Only one queue builds on this PC at a time, in whatever repo: a second one says who holds the line and exits with code 3. `selfwind queue --one` carries one plan and stops. A plan that needs an answer keeps its question and the next plan starts; a plan that stops for another reason gets the reason written down as a question.';
const ANSWER = '- `selfwind answer <plan> <question id> <text> | --accept` writes the answer to a parked question down and starts nothing itself. `selfwind queue` carries the plan on with it: an accepted merge or release question approves that step, and the answer to a parked checkpoint goes to the lead. `--accept` takes the recommendation as the answer. A question is kept in `plans/<plan id>.questions.json` and parks only its own plan.';
const ADD_PREFIX = '- `selfwind add <plan file>`';
const PLAN_PREFIX = '- `selfwind plan "<idea>" [--print]`';
const DAEMON = '- `selfwind daemon` keeps the line moving on this PC: start it once in a terminal and leave it open. It goes through the repos on its list in turn and lets `selfwind queue --one` carry one plan per repo and turn, as a process of its own. It looks when it starts, every five minutes, and at once when `selfwind add`, `selfwind answer`, `selfwind start` or `selfwind repos add` tells it. A repo whose root is on another branch than the one it ships to is skipped, and the daemon says so. It prints what it does and keeps it in `~/.selfwind/daemon.log`. Ctrl+C stops it cleanly: the running build ends with it, and the next start goes on from where the plan stood. Only one daemon runs at a time. `selfwind daemon --once` does one round and stops.';
const STATUS = '- `selfwind status` lists the plans of the repo you are in by their four states. `selfwind status --all` shows every repo on the daemon\'s list in one place: whether a daemon runs, what is being built right now, and per repo the plans that are not shipped, with every open question, its recommendation and the command that answers it.';
const REPOS = '- `selfwind repos` lists the repos the daemon looks at, each with the branch it ships to. `selfwind repos add [<path>...]` puts a repo on the list with the branch that is checked out in it at that moment, and `selfwind repos remove [<path>...]` takes one off. Without a path both mean the repo you are in. The list is kept per user, in `~/.selfwind/repos.json`.';

test('readme start line: start writes a goal down and the queue builds it', () => {
  const hits = readme.filter((l) => l.startsWith('- `selfwind start "<goal>"`'));
  assert.equal(hits.length, 1);
  const i = readme.indexOf(hits[0]);
  assert.equal(hits[0], START);
  assert.equal(readme[i + 1], QUEUE);
});

test('readme answer line: answer writes down and the queue carries the plan on', () => {
  const hits = readme.filter((l) => l.startsWith('- `selfwind answer <plan> '));
  assert.equal(hits.length, 1);
  const i = readme.indexOf(hits[0]);
  assert.equal(hits[0], ANSWER);
  assert.ok(readme[i - 1].startsWith(ADD_PREFIX));
});

test('readme queue line: the queue carries every ready plan and plans a goal', () => {
  const hits = readme.filter((l) => l.startsWith('- `selfwind queue`'));
  assert.equal(hits.length, 1);
  const i = readme.indexOf(hits[0]);
  assert.equal(hits[0], QUEUE);
  assert.ok(readme[i + 1].startsWith(PLAN_PREFIX));
});

test('readme one builder: the queue line names the lock, its exit code and --one', () => {
  const hits = readme.filter((l) => l.startsWith('- `selfwind queue`'));
  assert.equal(hits.length, 1);
  assert.ok(hits[0].includes('Only one queue builds on this PC at a time'));
  assert.ok(hits[0].includes('exits with code 3'));
  assert.ok(hits[0].includes('`selfwind queue --one` carries one plan and stops'));
});

test('readme: start --plan is named nowhere', () => {
  assert.equal(readme.some((l) => l.includes('start --plan')), false);
});

test('readme daemon line: the daemon keeps the line moving', () => {
  const hits = readme.filter((l) => l.startsWith('- `selfwind daemon`'));
  assert.equal(hits.length, 1);
  const i = readme.indexOf(hits[0]);
  assert.equal(hits[0], DAEMON);
  assert.equal(readme[i + 1], REPOS);
});

test('readme signal: the daemon line names the four commands that tell it', () => {
  const hits = readme.filter((l) => l.startsWith('- `selfwind daemon`'));
  assert.equal(hits.length, 1);
  assert.ok(hits[0].includes('and at once when'));
  for (const cmd of ['`selfwind add`', '`selfwind answer`', '`selfwind start`', '`selfwind repos add`']) {
    assert.ok(hits[0].includes(cmd), cmd);
  }
});

test('readme status line: status and status --all', () => {
  const hits = readme.filter((l) => l.startsWith('- `selfwind status`'));
  assert.equal(hits.length, 1);
  assert.equal(hits[0], STATUS);
});

test('readme repos line: the repo list and its branch', () => {
  const hits = readme.filter((l) => l.startsWith('- `selfwind repos`'));
  assert.equal(hits.length, 1);
  const i = readme.indexOf(hits[0]);
  assert.equal(hits[0], REPOS);
  assert.ok(readme[i + 1].startsWith('- `selfwind language [en|nl]`'));
  assert.ok(readme[i + 2].startsWith('- `selfwind start "<goal>"`'));
});

const SEATS = '- `selfwind seats` lists the seats and how full each login is, as the harness last said it: the share of its five-hour window and of its weekly window that is used, when each resets, and how old that reading is. `selfwind seats --fresh` asks each login first, with one short session per seat. A seat with no reading yet shows the tokens Selfwind itself used on it in this repo in the last five hours. `selfwind seats add <name>` adds one.';

test('readme seats line: seats shows how full each login is and --fresh asks', () => {
  const hits = readme.filter((l) => l.startsWith('- `selfwind seats`'));
  assert.equal(hits.length, 1);
  assert.equal(hits[0], SEATS);
});

const PLAN_REVIEW = '- Before a build starts, one fresh session with read-only tools reads the new plan once, with the files its tasks own in its prompt: does every rule of a task have a test, can every test, pin and `use` command work, and does the plan agree with the code. When it fails the plan, a lead rewrites the plan once and the build starts: nobody reads the rewrite. The reasons stand in `.selfwind/ledger.jsonl`, and the proof and the review of each checkpoint stay the gates. Its skill is `skills/plan-reviewer`.';

test('readme plan review: a new plan is read before its build, rewritten once on a fail, and built either way', () => {
  const hits = readme.filter((l) => l.startsWith('- Before a build starts,'));
  assert.equal(hits.length, 1);
  assert.equal(hits[0], PLAN_REVIEW);
  assert.ok(readme[readme.indexOf(hits[0]) - 1].includes('The three role skills'));
});

const PINS = '- `selfwind pins <plan> <task> <pins file>` tries the pins of one task in the directory you are in. For each criterion of the task it runs the test, applies the one-line change of its pin, sees the test fail and puts the file back, and it prints one line per pin: `PASS`, or `FAIL` with the step that went wrong. A builder runs it once for all its pins instead of trying each one by hand. It changes nothing in the plan.';

test('readme pins line: pins tries the pins of one task and prints one line per pin', () => {
  const hits = readme.filter((l) => l.startsWith('- `selfwind pins <plan> <task> <pins file>`'));
  assert.equal(hits.length, 1);
  assert.equal(hits[0], PINS);
  assert.ok(readme[readme.indexOf(hits[0]) - 1].startsWith('- `selfwind prove <plan> [checkpoint]`'));
});
