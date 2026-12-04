# The started intake clears itself

## Goal

When the owner says yes to a direction, the daemon writes each goal with `startGoal`, and the new cards show in Ready. Today the intake record then stays in `intake.json` in state `started` for good. The page no longer draws it, but the record has to be dismissed by hand. After this plan, a record whose goals were all written leaves `intake.json` at once, in the same step that would have turned it `started`. So `/intake/list`, a reload and a second tab all show the same thing, and the new cards in Ready are the only notice. A daemon that starts also removes every `started` record that is already stored, in `recoverIntakes`, next to its other repairs. These stay as they are: failed records with their error and their Remove button (also a failed record that has some plans), records in state running, waiting or writing, the goals session, `startGoal`, the `/intake/list` reply, and the look of the board page. The page already shows only open and failed records, so `src/board.ts` and `test/board.test.ts` need no change.

Both open points are settled from the code. The record leaves at once, because the board has no started line any more, so a short notice would add page code for a line that is not drawn. The record is removed in the intake store, so every reader sees the same list without a filter.

## Read first

- `src/intake.ts`: `goals` (the loop over `startGoal` and the final `settle` to `started`), `settle` (its `started` log branch), `isIntake`, `readIntakes`, `recoverIntakes`, `mutate`, and the `cancel` action, which shows how a record is removed.
- `src/cmd/daemon.ts` line 54: the daemon calls `recoverIntakes(home)` at start.
- `test/intake.test.ts`: the tests named `intake yes`, `intake correction`, `intake failures`, `intake recover`, `intake log`, `board image goals`, `intake json choices` and `intake json old record`, which read a `started` record today.
- `src/board.ts` `drawIntakes`: it keeps only running, waiting, writing and failed records. Do not change it.

Pinned lines:

- `intake-log` of `plans/0035-board-part-3-of-5-new-goal-from-the-page.md` pins `else if (next.state === 'started') d.log(` in `src/intake.ts`, and this plan removes that line. Its claim also covers `intake-yes` of the same plan, which says the yes ends in "a started record with the plan ids". Its pinned line `for (const goal of got.goals) {` stays.

## Tasks

```json
[
  {"id":"t1","checkpoint":"c1","title":"Remove an intake record once its goals are written, and clear stored started records at daemon start","owns":["src/intake.ts","test/intake.test.ts","plans/0035-board-part-3-of-5-new-goal-from-the-page.md"],"waits":[],"why":"One change to the intake store, its tests and the older plan whose criteria it replaces."}
]
```

### t1

In `src/intake.ts`:

- `goals(home, root, rec, d)`: after every goal of the reply is written with `startGoal`, remove the record from `intake.json` instead of calling `settle(..., { state: 'started', plans, error: null }, d)`. Remove it with `mutate`, by its id, the way the `cancel` action does. Then log exactly the line logged today, `intake <id> <root>: started <plan ids joined by ", ">`, and call `d.wake()` once, as now. When the record is already gone at that point (a cancel during `startGoal`), log and wake all the same: the plans exist. The test `intake started clears` covers this case (see below).
- A `startGoal` that throws still settles the record `failed` with its error and the plans written so far. That path does not change. Its test is the last case of `intake failures` (the `disk full` case: a failed record with plans `['0001-one']`, error `disk full` and no wake). Keep that case exactly as it is; it must still pass.
- `settle`: drop the branch that logs a `started` state. Nothing turns a record `started` any more.
- `recoverIntakes(home)`: also remove every record in state `started` from the list, next to running → failed and writing → waiting. Leave waiting and failed records and entries that are not valid records exactly as they are. `mutate` still writes nothing when nothing changed.
- Keep `'started'` in `IntakeState` and in `STATES`, so that an old record still reads until a daemon start clears it.
- `boardIntake` does not change.

In `test/intake.test.ts`:

- Add a test named `intake started clears: ...` with two cases.
  - A yes whose goals session gives two goals leaves both goal files under `plans/`, one wake and the log line `intake <id> <root>: started 0001-first-goal, 0002-second-goal`. Its record is gone from `readIntakes(home)`, and a failed record and a waiting record that were in the file before stay byte for byte.
  - A record that is gone before the last goal is written still gets the started line and one wake. Patch `fs.writeFileSync` the way the `disk full` case of `intake failures` does: when the goal file of the last goal is written, first write `intake.json` (with the real `writeFileSync`) without that record, then write the goal file. After `intakesIdle()`, both goal files exist, `readIntakes(home)` holds no record with that id, the log holds the started line with both plan ids, and the wake count is 1.
- Add a test named `intake restart clears: ...`. Its file holds a started, a waiting, a failed, a running and a writing record, plus one entry that is not a valid record (for example `{ "id": "bad", "state": "gone" }`).
  - Before `recoverIntakes`, `readIntakes(home)` holds the started record unchanged, so the test fails when `'started'` leaves `STATES`.
  - After `recoverIntakes`, read the raw file with `JSON.parse(readFileSync(intakeFile(home), 'utf8'))`, not through `readIntakes`. No entry has state `started`. The waiting and failed records and the invalid entry are deep-equal to what was written. The running and writing records are repaired as today.
  - A second call on that result writes nothing: the file text stays the same.
- Update the tests that expect a `started` record after a yes to expect no record: `intake yes` (keep `intake yes` in its name), `intake correction`, `intake json choices` (both), and `intake json old record`, where the `choices` check moves to before the goals session ends. In `board image goals`, take the plan ids from the files under `plans/` or from the log line, not from the record. In `intake recover`, a stored started record is now gone: drop the `started` record from its fixture and from its expected lists, and keep its name. The expected lines of `intake log` stay the same.

In `plans/0035-board-part-3-of-5-new-goal-from-the-page.md`, add two lines to the end of `## Replaced`:

- `- intake-yes, replaced by 0060-board-intake-list-keeps: After the last goal of a yes is written, the record leaves intake.json instead of turning started, with one wake.`
- `- intake-log, replaced by 0060-board-intake-list-keeps: The started line is logged by goals when it removes the record, with the same text, and settle no longer logs a started state.`

## Checkpoints

```json
[
  {"id":"c1","title":"A started intake leaves the intake list by itself","delivers":"When the goals of a yes are all written, the intake record is removed from intake.json, so /intake/list, a reload and a second tab no longer hold it, while the new cards show in Ready. A daemon that starts removes the started records already stored. Failed, running, waiting and writing records stay as they are.","use":["node","--test","--test-name-pattern","intake started clears","test/intake.test.ts"],"status":"done","commit":"208299aac77a1d85b6e1be5165fd0f3fe8a20832","evidence":"2026-12-04T19:50:47.390Z: 2 of 2 criteria proved. Tokens 602589, wall clock 156 s, human touches 0. Levels: t1 haiku/low, reviewer haiku/high."}
]
```

## How it runs

- One builder builds t1. Then the driver runs the proof and the whole suite (`npm test`), and commits c1 with the plan 0035 file in the same commit.
- No step needs a human, so this plan has no `actions` block.
- A real try after the ship: the owner restarts the daemon, and the started intakes already stored are gone from the board after a reload. Then the owner says yes to one new direction. Its intake card goes away while its new cards show in Ready, and a failed intake still shows its error and its Remove button.

## The proof

```json
[
  {"id":"intake-started-clears","task":"t1","claim":"When every goal of a yes is written, the intake record is removed from intake.json, with the started log line and one wake, while the other records stay as they were.","test":["node","--test","--test-name-pattern","intake started clears","test/intake.test.ts"],"mutation":{"file":"src/intake.ts","intent":"Write the record as started with its plans instead of removing it after the last goal is written.","find":"if (at >= 0) list.splice(at, 1);","replace":"if (at >= 0) list[at] = { ...(list[at] as Intake), state: 'started', plans };"},"status":"passed","evidence":"2026-12-04T19:49:31.379Z test 204 ms, changed run exit 1"},
  {"id":"intake-recover-started","task":"t1","claim":"On daemon start recoverIntakes removes every stored started record and leaves waiting and failed records unchanged.","test":["node","--test","--test-name-pattern","intake restart clears","test/intake.test.ts"],"mutation":{"file":"src/intake.ts","intent":"Leave a record in state started in place on recovery.","find":"if (x.state === 'started') list.splice(i, 1);","replace":"if (x.state === 'started') list[i] = x;"},"status":"passed","evidence":"2026-12-04T19:49:31.824Z test 176 ms, changed run exit 1"}
]
```

## Review and hand over

The reviewer gets the checkpoint's records and the diff, and answers:

- Does each test really test its claim, and does each pin match its intent and change behaviour?
- Can a record still be written in state `started` anywhere in `src/`?
- Does a `startGoal` that throws still leave a failed record with its error and the plans written so far, so the owner can read why it failed, and does the `disk full` case of `intake failures` still pass unchanged?
- Does a record that is gone before the last goal is written still get the started line and one wake?
- Do running, waiting, writing and failed records and invalid entries stay exactly as before, in `goals` and in `recoverIntakes`?
- Does `'started'` stay in `IntakeState` and `STATES`?
- Is the started log line still written once, with the same text?
- Do `src/board.ts`, `startGoal` and the goals prompt stay unchanged?
- Does `plans/0035-board-part-3-of-5-new-goal-from-the-page.md` get the two `## Replaced` lines in the same commit?

The driver runs the proof and the whole suite, and ships. After the ship, the owner tries it once for real, as How it runs says.
