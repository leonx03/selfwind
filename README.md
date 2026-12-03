<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/img/logo-dark.svg">
    <source media="(prefers-color-scheme: light)" srcset="docs/img/logo-light.svg">
    <img alt="The Selfwind logo: the rotor that winds a self-winding watch." src="docs/img/logo-light.svg" width="112">
  </picture>
</p>

<h1 align="center">Selfwind</h1>

An open-source software factory you attach to an existing repo. It keeps a board of work moving on its own, from a ready item to a released change, and stops for a human only when the decision is really theirs.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/img/board-dark.svg">
    <source media="(prefers-color-scheme: light)" srcset="docs/img/board-light.svg">
    <img alt="The board has four states. Ready work is picked up at once and becomes Building. Building becomes Shipped when it is merged and released. A question only you can answer moves the work to Needs answer, and your answer moves it back to Ready." src="docs/img/board-light.svg" width="620">
  </picture>
</p>

It is measured on three things: usage, time and autonomy.

## Try it in one minute

In a clone of this repo:

    node bin/selfwind.ts demo --adapter fake

It carries one small plan through the whole loop without a real agent session: it builds the task, promotes its files, proves the claim, reviews the change, uses it and commits. It prints each step as it goes.

`node bin/selfwind.ts status` lists the plans of this repo by their state.

## Use it on your repo

Selfwind has run on Windows only. You need Node 24 or newer, git, and [Claude Code](https://claude.com/claude-code) logged in. For a repo on GitHub you also need the `gh` command logged in, because Selfwind merges there through a pull request. Below, `selfwind` stands for `node <path to your clone of Selfwind>/bin/selfwind.ts`.

1. **Start the daemon.** Run `selfwind daemon` in a terminal of its own and leave it open. It builds what is ready in every repo on the list, and prints the address of the board, `http://127.0.0.1:4747/`: open it in a browser to see what waits for you, what is ready and what is being built.
2. **Add your repo.** Check out the branch your changes land on, then add the repo in one of the two ways under "Add a repo" below.
3. **Give it work.** `selfwind plan "<idea>"` opens a session that restates your idea, waits for your yes and starts it as one goal, or as several when it is too big for one plan. `selfwind start "<goal>"` takes a goal you wrote yourself. Either way Selfwind writes the plan itself. `selfwind add <plan file>` puts a plan you wrote in the queue. A plan is a file in the folder `plans/` of your repo.
4. **Answer when it asks.** `selfwind status --all` shows what is being built and every open question, each with a recommendation and the command that answers it.

Know this before you start it on a repo you care about:

- **It does not ask before it merges.** When a plan is built and your suite is green, Selfwind merges it into your branch, and pushes it when the repo has a remote. To be asked first, add `"gates": ["merge"]` to the config: the merge then waits as a question.
- **Its build sessions edit files and run commands on your PC without asking.** Each one works in a work tree of its own under `.selfwind/` and starts from a short list of environment variables in place of yours (`selfwind env` prints their names), but no sandbox holds it there.

### Add a repo

**On the board.** Click **+ Add repo** next to the repo tabs and type the folder of the repo on this PC. The board shows what it found: the branch, the remote and the test command, taken from `scripts.test` in `package.json` and run as `cmd /c npm test` on Windows. Change the command there if it is not the one that runs your whole suite. **Attach repo** writes `selfwind.config.json` with that command as the suite, the line `.selfwind/` in `.gitignore` and a short Selfwind section in `AGENTS.md`, commits the three files in one commit and puts the repo on the list. Its tab appears with an empty board.

**By hand.** In the root of your repo, commit a file `selfwind.config.json` that names the command of your whole test suite, for example `{ "suite": ["node", "--test"] }`. Selfwind starts it without a shell, so name the program itself: `npm` does not start that way on Windows, so write `["cmd", "/c", "npm", "test"]` there. Add the line `.selfwind/` to your `.gitignore`: that folder holds Selfwind's work trees and its ledger. Then run `selfwind repos add <path>`, or `selfwind repos add` inside the repo.

## Commands

The eight you use most:

| Command | What it does |
|---|---|
| `selfwind daemon` | Builds what is ready in every repo on its list, until you stop it. |
| `selfwind repos add` | Puts the repo you are in on that list. |
| `selfwind start "<goal>"` | Writes a goal down. Selfwind plans it and builds it. |
| `selfwind plan "<idea>"` | Opens a session that restates your idea, waits for your yes and starts it as one goal or several. |
| `selfwind add <plan file>` | Puts a finished plan in the queue. |
| `selfwind status --all` | Shows every repo on the list: what is being built and which questions are open. |
| `selfwind answer <plan> <question id> --accept` | Takes the recommendation as your answer, and the plan goes on. |
| `selfwind seats` | Shows how full each login is. |

Every command, and how Selfwind spreads its sessions over several logins: [`docs/commands.md`](docs/commands.md).

## Read on

- [`docs/faq.md`](docs/faq.md): why the daemon skips a repo, and what to do then.
- [`AGENTS.md`](AGENTS.md): the charter. What Selfwind is and the rules it is built by.
- [`plans/`](plans/): what was built, and how each claim was proved.

## Status

Early. The loop works, and Selfwind uses it to build itself: the newest plans in [`plans/`](plans/) were built, proved and merged by the daemon without a human touch. It has run on Windows only, with Claude Code as the harness. You answer its questions on the board or in the terminal, and a manual action still runs in the terminal.

## Credits

Selfwind is built on ideas of others. The [charter](AGENTS.md#credits) names them.

## License

[MIT](LICENSE)
