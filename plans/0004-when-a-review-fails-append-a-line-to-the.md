# 0004 When a review fails, append a line to the ledger

## Goal

When a reviewer rejects a checkpoint, the run appends one line to the ledger at `.selfwind/ledger.jsonl`. The line names the plan, the checkpoint and the reviewer's reasons. A passed review and a review that is limited write no such line.

## Read first

- `src/ledger.ts`: the `Entry` union, `SCHEMA`, `valid`, `append`.
- `src/run.ts` lines 242 to 285: `reviewStep`, where a failed verdict sets `st.review = 'failed'`. `planId`, `ledger` and `now()` are already in scope there.
- `test/ledger.test.ts` and `test/run.test.ts`: the existing test style for the ledger and the run loop.
- `package.json`: the test script is `node --test "test/*.test.ts"`.

## Tasks

```json
[
  {"id":"ledger-review-kind","checkpoint":"review-line","title":"Add a review entry kind to the ledger","owns":["src/ledger.ts","test/ledger.test.ts"],"waits":[],"why":"Owns the new entry type that the run step writes."},
  {"id":"run-review-append","checkpoint":"review-line","title":"Append the review line when a review fails","owns":["src/run.ts","test/run.test.ts"],"waits":["ledger-review-kind"],"why":"Calls append with the review entry type, which only exists after ledger-review-kind lands."}
]
```

### ledger-review-kind

- Add `ReviewFailed` to the `Entry` union with `kind: 'review'`, `at: number`, `plan: string`, `checkpoint: string`, `reasons: string`.
- `reasons` is the reviewer's reasons joined with `\n`. JSON encoding keeps the entry on one line.
- Add a `review` row to `SCHEMA`. `valid` must reject a review entry that lacks any of its fields.
- `append` and `read` keep their signatures and need no change.

### run-review-append

- In `reviewStep`, after `reasons` is built and before `st.review = 'failed'`, call `append(ledger, { kind: 'review', at: now(), plan: planId, checkpoint: cp.id, reasons: reasons.join('\n') })`.
- Do not append on `pass`, nor on `limited`, which already returns early.
- An `error` or `timeout` outcome goes through the same failed branch and does append, with its synthetic reason.
- Do not change the blame logic or the notes.

## Checkpoints

```json
[
  {"id":"review-line","title":"A failed review leaves a ledger line","delivers":"After a rejected review, .selfwind/ledger.jsonl gains one review line with the plan, the checkpoint and the reasons.","use":["node","bin/selfwind.ts","status"],"status":"done","commit":"cac7f62d332036a18c285639370c904dc2a9bc49","evidence":"2026-11-30T13:01:05.436Z: 2 of 2 criteria proved. Tokens 946737, wall clock 317 s, human touches 0. Levels: ledger-review-kind haiku/high, run-review-append haiku/high, reviewer sonnet/medium."}
]
```

## How it runs

Both tasks write to `review-line`. `ledger-review-kind` goes first because `run-review-append` waits on it. Each task owns its files alone, so no two owners share a file in the checkpoint. The use command runs the CLI through its real entry point. It does not drive a failed review, so the two criteria carry the proof of that path.

## The proof

```json
[
  {"id":"ledger-review-kind-valid","task":"ledger-review-kind","claim":"A review entry with plan, checkpoint and reasons is valid and reads back; one without reasons is rejected.","test":["node","--test","--test-name-pattern=review entry","test/ledger.test.ts"],"mutation":{"file":"src/ledger.ts","intent":"Drop the reasons field from the review schema so an entry without reasons is accepted.","find":"checkpoint: 'str', reasons: 'str' }","replace":"checkpoint: 'str' }"},"status":"passed","evidence":"2026-11-30T13:00:37.660Z test 115 ms, changed run exit 1"},
  {"id":"run-review-append-failed","task":"run-review-append","claim":"A failed review appends one review line with the plan, the checkpoint and the joined reasons; a passed review appends none.","test":["node","--test","--test-name-pattern=failed review","test/run.test.ts"],"mutation":{"file":"src/run.ts","intent":"Remove the append call so a failed review writes no ledger line.","find":"append(ledger, { kind: 'review'","replace":"void 0 && append(ledger, { kind: 'review'"},"status":"passed","evidence":"2026-11-30T13:00:59.048Z test 12301 ms, changed run exit 1"}
]
```

## Review and hand over

A reviewer reads the diff against each task and checks that the criteria match the claims. The driver runs the proof, then the use command, then commits the checkpoint as `selfwind: 0004 review-line done`. The checkpoint evidence records the criteria proved and the token usage, as other checkpoints do.
