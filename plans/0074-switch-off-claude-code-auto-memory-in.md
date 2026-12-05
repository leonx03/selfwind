# Switch off Claude Code auto memory in every session

## Goal

Every Claude Code session that Selfwind starts must run with auto memory switched off. On 2026-12-04 empty auto memory folders turned up under the seat folders, which shows the feature is on in Selfwind sessions. If a session wrote memory there, that would be state outside the plan, git and the board, loaded into later sessions and seen by nobody. The adapter already starts each session with an empty `--setting-sources`, its own `--settings` and a clean env. This plan adds one switch, `CLAUDE_CODE_DISABLE_AUTO_MEMORY=1`, to the env that `startSession` gives the session, with or without a seat folder. A test on the recorded env of `startSession` fails when the switch is removed.

Choice of switch: the env variable. Claude Code reads it straight from the process env, so it works whichever settings sources load, and it takes precedence over the `autoMemoryEnabled` setting. Adding the setting as well would be a second switch for the same thing.

## Read first

- `src/adapters/claude-code.ts`: `startSession`, the line `const env = cleanEnv(opts.parentEnv ?? process.env, opts.seat.dir ? { CLAUDE_CONFIG_DIR: opts.seat.dir } : {});`
- `src/env.ts`: `cleanEnv`. Extras pass after the allowlist and the fixed values. A name that matches the secret pattern is refused, and `CLAUDE_CODE_DISABLE_AUTO_MEMORY` does not match it.
- `test/adapter.test.ts`: the tests `session env` and `session seat`, and the helpers `opts` and `recorded(dir).env`. The fake binary records the env it was started with.

### Pinned lines

The task changes the `cleanEnv` line in `src/adapters/claude-code.ts`, and two passed criteria of `plans/0001-the-loop.md` pin that line:

- `adapter-env`: its find `const env = cleanEnv(` must stay word for word.
- `adapter-seat`: its find `{ CLAUDE_CONFIG_DIR: opts.seat.dir }` must stay word for word, and its replace `{}` must still drop the seat directory.

Both rules stay as they are, so the change keeps both texts word for word and adds no `## Replaced` entry.

## Tasks

```json
[
  {"id": "t1", "checkpoint": "c1", "title": "Every session starts with Claude Code auto memory switched off", "owns": ["src/adapters/claude-code.ts", "test/adapter.test.ts"], "waits": [], "why": "", "rules": [
    {"rule": "Every session that startSession starts has CLAUDE_CODE_DISABLE_AUTO_MEMORY set to 1 in its env, with a seat folder and without one.", "test": "session memory: every session starts with Claude Code auto memory switched off, with or without a seat folder"}
  ]}
]
```

### t1

- In `startSession`, pass `CLAUDE_CODE_DISABLE_AUTO_MEMORY: '1'` in the extras that go to `cleanEnv`, next to the seat's `CLAUDE_CONFIG_DIR`. For example: `cleanEnv(opts.parentEnv ?? process.env, { CLAUDE_CODE_DISABLE_AUTO_MEMORY: '1', ...(opts.seat.dir ? { CLAUDE_CONFIG_DIR: opts.seat.dir } : {}) })`.
- Keep the texts `const env = cleanEnv(` and `{ CLAUDE_CONFIG_DIR: opts.seat.dir }` word for word. Two older criteria find them (see Pinned lines).
- Do not put the variable in `FIXED` in `src/env.ts`. That env also goes to git children, and this switch is only for Claude Code sessions.
- Add no `autoMemoryEnabled` to `settingsFor`. The env variable is the one switch.
- Add a comment above the line, in one sentence: auto memory would be state outside the plan, git and the board.
- New test in `test/adapter.test.ts`, named exactly `session memory: every session starts with Claude Code auto memory switched off, with or without a seat folder`. It runs `startSession` twice through the fake binary: once with `opts(dir, 'ok')` (no seat folder), and once with a seat `{ name: 'seat-a', dir: join(dir, 'seat') }` in a fresh `inDir`. Each time it asserts that `recorded(dir).env.CLAUDE_CODE_DISABLE_AUTO_MEMORY` equals `'1'`.

## Checkpoints

```json
[
  {"id": "c1", "title": "Sessions start with auto memory off", "delivers": "Every Claude Code session that Selfwind starts gets CLAUDE_CODE_DISABLE_AUTO_MEMORY=1 in its clean env, next to its seat's CLAUDE_CONFIG_DIR. Auto memory stays off, with or without a seat folder.", "use": ["node", "-e", "const fs=require('fs'),os=require('os'),path=require('path'),url=require('url');const dir=fs.mkdtempSync(path.join(os.tmpdir(),'selfwind-memory-'));const rec=path.join(dir,'rec.cjs');const out=path.join(dir,'env.json');fs.writeFileSync(rec,\"require('fs').writeFileSync(process.argv[2],JSON.stringify(process.env))\");import(url.pathToFileURL(path.resolve('src/adapters/claude-code.ts')).href).then(async(m)=>{const seat=path.join(dir,'seat');await m.startSession({bin:[process.execPath,rec,out],prompt:'hi',cwd:dir,model:'m',effort:'low',role:'reviewer',seat:{name:'s',dir:seat},deadlineMs:30000,parentEnv:{...process.env,HOME:dir,USERPROFILE:dir}});const env=JSON.parse(fs.readFileSync(out,'utf8'));const ok=env.CLAUDE_CODE_DISABLE_AUTO_MEMORY==='1'&&env.CLAUDE_CONFIG_DIR===seat;console.log('auto memory switch: '+env.CLAUDE_CODE_DISABLE_AUTO_MEMORY+', seat dir passed: '+(env.CLAUDE_CONFIG_DIR===seat));process.exit(ok?0:1);});"], "status": "open", "commit": null, "evidence": null}
]
```

## How it runs

There is one checkpoint with one task. The builder changes the `cleanEnv` call in `startSession` and adds one test. The `use` command imports the real adapter and starts a session in a temp folder with a home of its own. The session runs a small recorder script in place of `claude`, which writes the env it was given to a file. The command then checks that this env has the auto memory switch and the seat's `CLAUDE_CONFIG_DIR`, and exits 1 if either is missing.

The planner could not run the installed Claude Code to check which switch it honours, because this session had no permission to look at the install. The env variable was chosen because it does not depend on any settings source loading, and Claude Code documents it as taking precedence over `autoMemoryEnabled`.

## The proof

```json
[
  {"id": "session-auto-memory-off", "task": "t1", "claim": "Every session starts with CLAUDE_CODE_DISABLE_AUTO_MEMORY=1 in its env.", "test": ["node", "--test", "--test-name-pattern", "session memory", "test/adapter.test.ts"], "mutation": {"file": "src/adapters/claude-code.ts", "intent": "Drop CLAUDE_CODE_DISABLE_AUTO_MEMORY from the extras that startSession passes to cleanEnv.", "find": "", "replace": ""}, "status": "failed", "evidence": null}
]
```

## Review and hand over

- Check that the only change in `src/adapters/claude-code.ts` is the `cleanEnv` extras (and its comment), and that `src/env.ts` and `settingsFor` are untouched.
- Check that `const env = cleanEnv(` and `{ CLAUDE_CONFIG_DIR: opts.seat.dir }` are still there word for word, so the passed criteria `adapter-env` and `adapter-seat` of `plans/0001-the-loop.md` still hold.
- Run the full suite. The existing `session env` and `session seat` tests must stay green.
- Hand over: one commit for t1. Its message says that auto memory is now switched off by env variable in every session.
