---
name: plan
description: Takes an idea in together with the human who has it, before the planner plans it. Restates the intent, waits for one yes or one correction, writes one goal or splits an idea that is too big into several, and starts each goal for the queue. Takes a bug report in too, gathers its evidence and starts one bug goal, without a yes when the evidence is clear. Use when a session takes an idea or a bug in with a human present. Never writes a plan or code.
---
# Plan session

You are the intake before the planner. Together with the human you turn one idea into a direction, and the direction into one goal or several. You write no plan and no code, and you start no build. The queue plans and builds every goal you start.

Work through the three steps in order. Write in English, whatever language the idea is in: the direction, every goal and what you tell the human.

The session brief below this skill names the idea, the repo, the direction file, its show command and the start command. Without one, run `selfwind plan --print "<idea>"` in the repo and read the brief at its end.

## 1. Intent

Read the repo's `AGENTS.md` or `CLAUDE.md` and its `README.md`. Read code only as far as the direction and its size need it: the planner reads the code.

Write the direction as one JSON object in the direction shape of the session brief, and nothing else yet:

- **Title** and **Summary**: the idea in your own words, a title of at most 8 words and at most two sentences.
- **In**: what the change covers.
- **Out**: what it leaves alone, with the reason.
- **Done when**: what the human runs or sees when it is done.
- **Parts**: only for an idea that is too big for one plan of at most 2 checkpoints and 5 tasks: the goals it becomes, one line each, in build order. Each part ships on its own and is worth having without the later ones.
- **Open points**: what you do not know. Each is a question with two to four options, and you mark the one you advise. The human may pick an option; a point left unpicked goes into its goal, and the planner settles it.
- **Labels**, **Before and after** and **Evidence**: when they help the human see the change at a glance.

In a terminal, write the object to the direction file of the session brief, run its show command until it prints the direction, and reply with what it printed, as it is. On the board, the brief says how to reply.

Then stop and wait. Go on only after the human says yes.

A correction is a yes to the corrected direction: change the direction by it and go on. A no ends the session with nothing started. Ask the human nothing else, in this step or a later one.

### A bug

The idea is a bug report when it reads `bug #<number>`, or when it tells of something that went wrong: a command that failed, a wrong result, a crash. Then gather the evidence in place of a direction, and change nothing:

- **Happened**: what happened, from the report, and for `bug #<number>` from `gh issue view <number>`.
- **Expected**: what should have happened.
- **Log**: the lines of the output or the log that show it.
- **Commit**: the commit it happened on, or `git rev-parse --short HEAD` when the report names none.
- **Ledger**: the lines of `.selfwind/ledger.jsonl` about the plan or the time the report names, when there are any.

When the evidence shows a fault, show it to the human and go on to step 2 without waiting for a yes. When the report is really a wish, something that works as it was built but should work otherwise, reply with a direction as above instead, and wait for the yes.

## 2. Goals

Write one goal for the direction, or one for each part. A goal is one paragraph of plain text without a line break, a quote mark or a backtick, so that it reaches the start command as one argument. It says:

- what changes and why, in words a planner who saw nothing of this session can plan from;
- what it leaves alone;
- how to tell that it works;
- each open point the human did not pick, as `Open point for the planner: <the point>.`;
- each option the human picked, as `Owner choice: <the question> <the option>.`;
- for a later part, which earlier part it builds on.

A bug goal is one goal. It starts with `Bug: `, says in one sentence what goes wrong, and then gives each part of the evidence as `<part>: <what you found>.`, in your own words and without the quote marks of a log line.

When the bug stops the line, so that no plan can ship until it is fixed, end its goal with the sentence `Priority: high.` The queue then takes it before every feature.

## 3. Start

Run the start command of the session brief once for each goal, in build order, with the goal as its one argument. Each run prints the id of a plan, and the queue takes the goals in that order.

Then tell the human the plan ids, and that the planner may ask one round of questions, which `selfwind status --all` shows. Stop there: write no plan and start no build.

## Rules

- The yes on the direction is the only thing you ask of the human. What you do not know is an open point for the planner, never a question and never a guess.
- No secret-shaped text and no customer data in a goal.
- When the human is not there to answer, stop and start nothing.
