# Plan 0002: add a version command

## Goal

Add a `version` subcommand to the `selfwind` CLI. Running `selfwind version` prints the `version` field from `package.json` on one line and exits 0. The command reads the file at runtime and does not hard-code the number. Nothing else changes.

## Read first

- `bin/selfwind.ts`: the dispatcher loads `src/cmd/<name>.ts` and calls its `summary` and `main(args)`.
- `src/cmd/check.ts`: the shape of an existing command (its `summary` wording and `main` return codes). Match it.
- `package.json`: the `version` field, currently `0.0.0`.
- `test/cli.test.ts`: how the CLI is spawned in tests. The new test uses the same approach.

## Tasks

```json
[
  {"id":"t1","checkpoint":"c1","title":"Version command and its test","owns":["src/cmd/version.ts","test/version.test.ts"],"waits":[],"why":""}
]
```

### t1

Signatures:

- `src/cmd/version.ts` exports `summary: string` and `main(args: string[]): Promise<number>`.
- `summary` follows the format of the other commands in `src/cmd`.
- `main` returns 2 and writes `usage: selfwind version` to stderr when any argument is passed.
- Otherwise `main` reads `package.json` from two levels above the command file, using `fileURLToPath(import.meta.url)`, and writes `${pkg.version}` followed by a newline to stdout. It returns 0.
- The file must contain the text `${pkg.version}` exactly once. The criterion's mutation depends on it.

Edge rules:

- Do not add a dependency. Use `node:fs`, `node:path` and `node:url` only.
- Do not edit `bin/selfwind.ts`, `package.json` or any other command. The dispatcher finds the new file by name.
- `test/version.test.ts` spawns `bin/selfwind.ts version` with `process.execPath`, as `test/cli.test.ts` does. It reads the expected version from `package.json` and asserts that stdout equals that version plus `\n` and that the exit code is 0.
- The test name contains `version prints the package.json version`.

## Checkpoints

```json
[
  {"id":"c1","title":"Version command","delivers":"selfwind version prints the version from package.json and exits 0","use":["node","bin/selfwind.ts","version"],"status":"done","commit":"aea3fb81a87f864aaefc16d88e783502bd3d9bbc","evidence":"2026-11-30T09:20:26.509Z: 1 of 1 criteria proved. Tokens 434931, wall clock 138 s, human touches 0. Levels: t1 haiku/high, reviewer sonnet/medium."}
]
```

## How it runs

1. Run t1 alone. It has no waits and no other tasks share its files.
2. The driver runs `node --test test/version.test.ts`, then the full suite with `npm test`, and then `node bin/selfwind.ts check plans/0002-add-a-version-command-that-prints-the.md`.
3. The driver runs `node bin/selfwind.ts prove plans/0002-add-a-version-command-that-prints-the.md c1`. Prove applies the mutation, expects the test to fail, restores the file, and records the evidence.
4. If the proof passes, the driver runs the checkpoint's `use` command and commits.

## The proof

```json
[
  {"id":"version-prints","task":"t1","claim":"selfwind version prints the version from package.json and exits 0.","test":["node","--test","test/version.test.ts"],"mutation":{"file":"src/cmd/version.ts","intent":"Print the package name instead of the version.","find":"${pkg.version}","replace":"${pkg.name}"},"status":"passed","evidence":"2026-11-30T09:20:22.145Z test 351 ms, changed run exit 1"}
]
```

The mutation has `find` set to `${pkg.version}` and `replace` set to `${pkg.name}`. The test compares stdout with the version from `package.json`, so it fails when the name is printed. Prove fills in `find` and `replace` when it pins the mutation.

## Review and hand over

- A fresh reviewer with no write tools checks that `version.ts` owns only its own logic, that the command matches the style of `check.ts`, and that nothing outside the two owned files changed.
- The driver runs `node bin/selfwind.ts version` and confirms it prints `0.0.0`.
- The driver updates checkpoint c1 to `done` with its commit and evidence, and sets the criterion to `passed`.
- Hand-over note: the version is read at runtime, so a `package.json` bump needs no code change.
