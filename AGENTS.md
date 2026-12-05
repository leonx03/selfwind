# Selfwind

An open-source software factory you attach to an existing repo. It keeps a board of work moving on its own, from a ready item to a released change, and stops for a human only when the decision is really theirs.

Like a self-winding watch, it keeps running because it is being used. Nobody winds it.

This file is the charter. Every agent and every contributor reads it first. `CLAUDE.md` imports it, and other harnesses read it as `AGENTS.md`.

## The problem

Agent setups tend to spend most of their tokens and hours on ceremony: a long interview, a spec, a slicing step, a layered build, review rounds. They wait on a human for every merge and release. Stuck work sits until someone notices. And they are tied to one repo and one harness.

## Measured on

- **Usage**: tokens per shipped change.
- **Time**: wall clock from Ready to Released.
- **Autonomy**: human touches per shipped change.

Every run logs all three. A change to Selfwind itself stays only if these numbers hold or improve.

## Rules

1. **English everywhere**: code, docs, board items, commits.
2. **Align, then plan once.** Restate the goal in your own words, ask one round of questions, write one plan file. The plan is the whole hand-off: someone who has never seen the project can build from it.
3. **The lead writes no code.** Tasks own their files, no two tasks in one checkpoint share a file, and tasks run in parallel unless the plan says why one waits.
4. **Checkpoints.** Each one delivers something that works on its own, is checked, committed, and recorded in the plan with its evidence.
5. **Proof, not trust.** Each acceptance criterion names one test and one one-line change that must make that test fail. Criteria start as failed. The lead checks the files, never a sub-agent's report. A fresh reviewer with no write tools grades the result. Then the change is used through its real entry point.
6. **Start low, step up on fail.** The config says which models each role uses, and in which order: the planner, the lead, the builder, the reviewer. A role starts on its first one, and a failed proof is the only reason to step up. By default a lead, a builder and a reviewer start low, and the planner starts on a strong model, because a weak plan costs more in rebuilds than a strong one costs to write.
7. **Nothing waits.** Every state has a deadline and an automatic next move: retry, step up, re-plan, park with a question. A question parks one item, never the line.
8. **Self-healing.** The plan file, git and the board are the only state, so any run can be killed and a fresh session continues from the plan. A red main reverts itself. A failed release rolls itself back.
9. **Merge and release are autonomous.** A green proof merges, a merge releases, a health check decides, rollback is automatic. A repo may declare gates in its config. The default is none.
10. **Context is a budget.** A fresh session per checkpoint, a stop at half-full context, and a repo map so agents read little.
11. **Facts are looked up, not re-read.** A small knowledge graph in the local store holds the project's facts and relations: who approves what, what depends on what, which decision covers which code. A lookup or the cheapest model answers from it in milliseconds. No agent reads the repo to learn what the graph already knows.
12. **Code mode.** Agents reach tools by writing a short script against a typed API (board, git, checks, monitoring) instead of one tool call per step, so only the result enters the context.
13. **Runs cannot edit the factory.** Hooks, config and the loop are read-only to the agents they govern.
14. **Harness-neutral.** Agent Skills (`SKILL.md`), `AGENTS.md` and plain scripts, with one thin adapter per harness.
15. **Local first.** The board is one small daemon with one embedded SQLite file. Agents read and write it through a local CLI and never call GitHub. A background sync mirrors it to GitHub issues through an outbox, so a rate limit or an outage delays the mirror, never the line.
16. **Simple until it hurts.** One process, one file. No external database, no sandbox fleet, nothing that needs more than a small server.
17. **Agents hold nothing.** No key, token or standing access is ever within an agent's reach. A session starts from an empty environment with an explicit allowlist. The factory does every privileged step (push, merge, release, sync) outside the session. A secret in a diff or a log fails the proof.
18. **Many seats.** Sessions spread over several logins of the same harness. A seat at its limit is skipped until it resets, so a limit delays one seat, never the line. A human logs each seat in once. Selfwind keeps a seat's name, never its token.

## The board

Four states: **Ready · Building · Needs answer · Shipped**. Ready work is picked up at once. Needs answer is the only place a human is asked for anything, and each question comes with a recommendation.

The board shows its fixed labels and buttons in the owner's language. Their translations, in `src/boardwords.ts`, are the only text in another language in the source: an exception to rule 1 that improves Time, because an owner reads a label in their own language sooner.

GitHub issues are the human's window, not the engine. The sync pushes state and questions out, and pulls new issues and the human's comments in: a conditional poll by default, a webhook where the server is reachable. An answer on the issue moves the item back to Ready.

## Attach

One command adds the skills, the `AGENTS.md` section, the config and the daemon to an existing repo. One command removes them.

## Not in v0

Infrastructure for hundreds of agents, an own web UI, a hosted service.

## Later

Noted, not planned. Each becomes a board item once the board exists.

- **Attach as a groom.** Attaching is an action, not a switch: explore the repo, pull everything into the local store, sort it, and flag unclear items and duplicates in one groom pass. Selfwind attaches to no repo until this exists.
- **A local visual app.** One place to see the whole board and answer the agents' questions fast. It waits for a good design.
- **A design agent or a design lead.** Where it sits in the setup is undecided.
- **A design pack.** One pack the whole brand is made from: cards, logos, sites, apps, socials, mail.
- **Clear agent reports.** What an agent did comes back as a report the human takes in at a glance: detailed and well structured, with a diagram where one is needed, and no long blocks of text, because those blur. Where the reports are shown is undecided: GitHub issues, the local app, or something else.

## Status

The loop works, and Selfwind builds itself with it. `selfwind daemon` carries a plan from Ready to a merged change without a human touch, and the plans in [`plans/`](plans/) say what was built and how each claim was proved. It has run on Windows only, with Claude Code as the harness. [`README.md`](README.md) says how to try it and how to use it.

Build order: the loop and its leads first. The board, the GitHub sync and attach are windows onto the loop and come after it. Until the board exists, the plan files are the board.

Open questions:

- The daemon's runtime. Proposal: TypeScript on Node with the built-in SQLite and no runtime dependencies. The loop is built that way. Measured on 2026-11-29: a native binary starts 20 to 40 ms faster per call and one agent turn takes about 3,300 ms, so the language is not where the time goes. The numbers are in the plan. Open until the daemon is built.
- The first repo Selfwind attaches to, after it builds itself.

## Working in this repo

- Be brief: lead with the result, keep the exact numbers, paths and commands.
- A change to a rule in this file goes through a pull request that says which of the three measures it improves.
- No secrets and no customer data, anywhere, ever. This repo is public.
- Design choices (brand, components, screens) are in [`DESIGN.md`](DESIGN.md). Read it before you change how a screen looks.

## Credits

- The planner in seven parts (goal, read first, tasks, checkpoints, how it runs, the proof, review and hand over), "align first", and "start low, step up on fail" are ideas from Kem Glitch (`kem_glitch` on Instagram), written here in our own words.
- [`anthropics/cwc-long-running-agents`](https://github.com/anthropics/cwc-long-running-agents): the default-FAIL contract, the fresh-context evaluator without write tools, the agent-maintained hand-off.
- [`anthropics/single-agent-loop-kit`](https://github.com/anthropics/single-agent-loop-kit): measure before and after, and keep a sub-agent only if the numbers say so.
- [`cloudflare/security-audit-skill`](https://github.com/cloudflare/security-audit-skill): an empty environment with an allowlist instead of redaction, one writer for shared state, only allowlisted files leave an agent's scratch directory, zero-dependency validators for machine-readable records, and two end states only: done, or incomplete with its reason.
- [Safely scaling multi-agent teams with Claude Fable 5.2](https://claude.dev/blog/safely-scaling-multi-agent-teams-with-fable-5-2/): first claim owns the task, one branch per agent with a gated merge, an external check decides done, agents cannot read or change their own loop.
- [`DietrichGebert/ponytail`](https://github.com/DietrichGebert/ponytail): solve the task with the least new code, reuse before writing, and say what was skipped. Written here in our own words.
- The working principles in [`principles/`](principles/): never block on the human on reversible work, subtract before you add, fix root causes, prove it works, test behaviour not implementation, guard the context window and encode lessons in structure are ideas from a masterclass by Lauren Tan as shown by Kem Glitch (`kem_glitch` on Instagram), written here in our own words; no text of it is copied.
