import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const text = readFileSync(new URL('../docs/commands.md', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const BIN = fileURLToPath(new URL('../bin/selfwind.ts', import.meta.url));

// The whole file, line for line. The last entry is the empty text after the last line break.
const DOC = [
  '# Commands',
  '',
  'Every command of Selfwind and what it does. Here `selfwind` stands for `node bin/selfwind.ts` in a clone of this repo, and for `node <path to that clone>/bin/selfwind.ts` in any other repo.',
  '',
  '- `selfwind daemon` keeps the line moving on this PC: start it once in a terminal and leave it open. It goes through the repos on its list in turn and lets `selfwind queue --one` carry one plan per repo and turn, as a process of its own. It looks when it starts, every five minutes, and at once when `selfwind add`, `selfwind answer`, `selfwind start` or `selfwind repos add` tells it. A repo whose root is on another branch than the one it ships to is skipped, and the daemon says so. It prints what it does and keeps it in `~/.selfwind/daemon.log`. Ctrl+C stops it cleanly: the running build ends with it, and the next start goes on from where the plan stood. Only one daemon runs at a time. `selfwind daemon --once` does one round and stops.',
  '- `selfwind repos` lists the repos the daemon looks at, each with the branch it ships to. `selfwind repos add [<path>...]` puts a repo on the list with the branch that is checked out in it at that moment, and `selfwind repos remove [<path>...]` takes one off. Without a path both mean the repo you are in. The list is kept per user, in `~/.selfwind/repos.json`.',
  '- `selfwind start "<goal>"` writes a goal down for the queue and starts nothing itself. `selfwind queue` plans the goal, builds it, merges it and releases it.',
  '- `selfwind queue` carries every plan that is ready, one after the other, and plans a goal that has no plan yet. `selfwind start` and `selfwind answer` leave the building to it. Only one queue builds on this PC at a time, in whatever repo: a second one says who holds the line and exits with code 3. `selfwind queue --one` carries one plan and stops. A plan that needs an answer keeps its question and the next plan starts; a plan that stops for another reason gets the reason written down as a question.',
  '- `selfwind plan "<idea>" [--print]` opens a plan session for an idea: an ordinary session of your harness that follows the plan skill. It is the intake before the planner: it restates the idea as a direction, waits for your yes or your correction, writes the goal, splits an idea that is too big into several goals, and starts each with `selfwind start`. It asks nothing else and writes no plan: what it does not know goes into the goal as an open point for the planner, who reads the code and asks at most one round of questions. It starts on the first `[model, effort]` pair of `models.intake` in `selfwind.config.json`, without that list on that of `models.planner`, and without both on the pair of `plan`, `claude-fable-5-2` at `xhigh` by default. `--print` prints the session\'s first message and starts nothing. With `--show <file>` it prints a direction file as plain text and starts nothing: the plan session uses it to show its direction in a terminal.',
  '- `selfwind add <plan file>` puts a checked plan in the queue: it copies the file to `plans/` and commits it. A plan that the check rejects, or whose number is taken, is refused.',
  '- `selfwind answer <plan> <question id> <text> | --accept` writes the answer to a parked question down and starts nothing itself. `selfwind queue` carries the plan on with it: an accepted merge or release question approves that step, and the answer to a parked checkpoint goes to the lead. `--accept` takes the recommendation as the answer. A question is kept in `plans/<plan id>.questions.json` and parks only its own plan.',
  '- `selfwind act <plan> <action> [--dry-run] [--no-report]` runs one manual action of a plan: steps only a human can do, such as a login or a first publish. A plan names such an action, or a builder finds one, and Selfwind asks one question about it: the answer `script it` writes its steps to `plans/<plan id>.actions.json`, and any other answer prints them as a list to do by hand. A step runs a command, shows a web address with the values to fill in and waits for Enter, or asks for a value that later steps use and that is never written down. A rerun goes on at the step that failed, `--dry-run` prints the steps and runs nothing, a step marked destructive asks `y/N` first, and an action that logs in logs out again, also when a step fails. When a command fails or does not start, the error goes back to Selfwind as a new goal, written down as `selfwind start` writes one: the step, how it ended and the last 20 lines the command wrote on standard error, with every value you typed shown as its `{name}` and without those lines when they read as a secret. It prints the id of the new plan, `selfwind queue` plans the fix, and after the fix you run the action again. `--no-report` leaves this out. Only a human starts it: inside an agent session it refuses.',
  '- `selfwind canvas [publish]` shows how far the design canvas named in `DESIGN.md` is behind `design/`. `publish` opens a Claude Code session on your own login that publishes the changed files of `design/project/` to the canvas, and writes the head commit to `.selfwind/canvas.json` when the session ends well. Only a human starts it. The board\'s canvas card goes away then, or when you answer Published.',
  '- `selfwind status` lists the plans of the repo you are in by their four states. `selfwind status --all` shows every repo on the daemon\'s list in one place: whether a daemon runs, what is being built right now, and per repo the plans that are not shipped, with every open question, its recommendation and the command that answers it.',
  '- The board: while `selfwind daemon` runs without `--once`, it serves a page on this PC only, at `http://127.0.0.1:4747/`, and prints that address when it starts. Open it in a browser. It shows the plans that `selfwind status --all` shows, in three lanes, Needs answer, Ready and Building, with each open question and its recommendation, and a row of links shows one repo or all. It follows the daemon by itself, without a reload, and says so when it cannot reach the daemon any more. On a Needs answer card, Follow advice takes the recommendation and Answer sends your own text, as `selfwind answer` does; only the page itself can send an answer, and a manual action still runs in the terminal with `selfwind act`. `SELFWIND_BOARD_PORT` sets another port, and `0` takes a free one. When the port is taken, the daemon says so and builds on without the board. The board shows its fixed labels and buttons in the language of its language picker, English or Dutch. The choice is kept per user, holds for every repo and stays after a restart. A label with no translation stays English, and what agents or you wrote is shown as written.',
  '- `selfwind check <plan>` validates a plan file.',
  '- `selfwind run [<plan>]` carries a plan through its checkpoints. With no plan it runs each plan in `plans/`. A plan with an open question is left alone, and a run that parks writes its question down.',
  '- `selfwind demo [--adapter fake] [--keep] [--ship]` runs the loop on a throwaway repo and prints the ledger summary. `--adapter fake` runs it without a real session; `--keep` keeps the repo; `--ship` also ships the plan to a local bare remote.',
  '- `selfwind ship <plan> [--approve <gate>]` merges a done plan into main, runs the suite on main, and releases. It needs a `suite` command in `selfwind.config.json`. After a finished ship it removes the plan\'s worktree and its branch. A ship that was cut off after its merge finishes on the next call: main is checked and the release runs then, so a release command must be safe to run twice.',
  '- `selfwind heal` runs the suite on main and reverts the last ship if main is red.',
  '- `selfwind prove <plan> [checkpoint]` decides a plan\'s criteria. For each one it runs the test, applies a pinned one-line change that must make the test fail, and puts the file back.',
  '- `selfwind pins <plan> <task> <pins file>` tries the pins of one task in the directory you are in. For each criterion of the task it runs the test, applies the one-line change of its pin, sees the test fail and puts the file back, and it prints one line per pin: `PASS`, or `FAIL` with the step that went wrong. A builder runs it once for all its pins instead of trying each one by hand. It changes nothing in the plan.',
  '- `selfwind env` prints the names of the variables a session would get, never a value. `selfwind scan` scans the working diff and the untracked files for secret shapes. `selfwind version` prints the version from `package.json`. `selfwind` with no arguments prints each command\'s summary.',
  '- `selfwind seats` lists the seats and how full each login is, as the harness last said it: the share of its five-hour window and of its weekly window that is used, when each resets, and how old that reading is. `selfwind seats --fresh` asks each login first, with one short session per seat. A seat with no reading yet shows the tokens Selfwind itself used on it in this repo in the last five hours. `selfwind seats add <name>` adds one.',
  '- `selfwind session --role <lead|builder|reviewer> --prompt <text>` runs one session on the free seat whose login has the most room, and logs it to `.selfwind/ledger.jsonl`.',
  '- `selfwind brief <plan> <task>` prints the builder brief of a task.',
  '- The three role skills in `skills/` (`lead`, `builder`, `reviewer`) are the instructions each role starts from. The plan skill (`plan`) is what a plan session with a human follows.',
  '- Before a build starts, one fresh session with read-only tools reads the new plan once, with the files its tasks own in its prompt: does every rule of a task have a test, can every test, pin and `use` command work, and does the plan agree with the code. When it fails the plan, a lead rewrites the plan once and the build starts: nobody reads the rewrite. The reasons stand in `.selfwind/ledger.jsonl`, and the proof and the review of each checkpoint stay the gates. Its skill is `skills/plan-reviewer`.',
  '',
  '## Seats',
  '',
  'A seat is a name, a harness and a config directory that you logged into once. Selfwind spreads sessions over the seats, so one seat at its limit does not stop the line.',
  '',
  'A session goes to the free seat whose login has the most room. Each build session writes into its line of `.selfwind/ledger.jsonl` how full its login was, as the harness said it: the share that is used of the five-hour window and of the week. The fuller of the two counts, and a window whose reset has passed counts as empty. A seat with no such line in this repo counts as empty too. With the same room, the seat on which Selfwind used the fewest tokens in the last five hours goes first.',
  '',
  'To add a seat, run `selfwind seats add <name>` and then the login command it prints, for example `CLAUDE_CONFIG_DIR=\'<dir>\' claude auth login` (on Windows, `$env:CLAUDE_CONFIG_DIR = \'<dir>\'; claude auth login`). Selfwind never reads or stores a login: it only points the harness at the directory.',
  '',
  'Check your own plan\'s terms first, before you run several seats, and keep what Anthropic told you.',
  '',
  '## The ledger',
  '',
  '`.selfwind/ledger.jsonl` holds one JSON line per event. The field `at` of every line is its start time, in milliseconds since 1970: when its session or step started, or the moment of an event that takes no time.',
  '',
  'A session line holds its wall clock in `wall_ms` and, when the harness reports it, its model time in `api_ms`; for Claude Code that is `duration_api_ms` of its result line. The tool time of a session is `wall_ms` minus `api_ms`.',
  '',
  'A step line holds a step outside the sessions: `prove`, `use`, `suite`, `merge` or `heal`, with its plan, its checkpoint, its wall clock in `wall_ms` and its outcome, `ok`, `failed` or `timeout`. The suite and the merge of a ship have an empty checkpoint, and a heal step names the plan of the last ship.',
  '',
];

test('commands doc: the file is its title, what selfwind stands for, the list about the commands, the section Seats and the section The ledger', () => {
  assert.deepEqual(text.split('\n'), DOC);
});

test('commands doc: AGENTS.md has the paragraph on the board\'s labels right after the paragraph that starts with Four states', () => {
  const agents = readFileSync(new URL('../AGENTS.md', import.meta.url), 'utf8').replace(/\r\n/g, '\n').split('\n');
  const at = agents.findIndex((line) => line.startsWith('Four states:'));
  assert.notEqual(at, -1);
  assert.equal(agents[at + 1], '');
  assert.equal(
    agents[at + 2],
    'The board shows its fixed labels and buttons in the owner\'s language. Their translations, in `src/boardwords.ts`, are the only text in another language in the source: an exception to rule 1 that improves Time, because an owner reads a label in their own language sooner.',
  );
});

test('commands all: every command that selfwind lists is named in the file', () => {
  const r = spawnSync(process.execPath, [BIN], { encoding: 'utf8', timeout: 120000 });
  assert.equal(r.status, 2);
  const names = r.stderr.split('\n').map((line) => /^ {2}([a-z]+)/.exec(line)).filter((m) => m !== null).map((m) => m[1]);
  assert.ok(names.includes('daemon'));
  for (const name of names) {
    assert.ok(text.includes(`\`selfwind ${name}\``) || text.includes(`\`selfwind ${name} `), name);
  }
});
