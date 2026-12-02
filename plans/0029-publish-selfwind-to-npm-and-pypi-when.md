# Plan 0029: a version tag publishes Selfwind to npm and PyPI

## Goal

Selfwind gets published to npm and to PyPI when the owner pushes a version tag, and no key or token is stored anywhere. Today `node scripts/build.ts <folder>` writes the npm package and `python scripts/wheel.py <folder>` writes the wheel, both with the version of `package.json`, which says `0.0.0` and keeps saying so. With this plan both scripts take an optional version as their last argument, so the version comes only from the tag. The `package.json` of the repo gets a `description` and a `repository` (`https://github.com/leonx03/selfwind`, the address npm compares with), and both packages carry them. A new GitHub workflow, `.github/workflows/publish.yml`, starts on a tag `v<number>.<number>.<number>`: its build job writes both packages with the version of the tag, installs each and checks that `selfwind version` prints that version; then a PyPI job publishes the wheel, and only after it an npm job publishes the npm package, so a wheel that PyPI refuses stops npm too. Both publish jobs use trusted publishing: `id-token: write` on those two jobs only, and the GitHub environment `release`. The workflow can also be started by hand, and that is a dry run: it builds and checks and publishes nothing. The README does not change; its install lines come after the first real publish (issue #45). What only the owner can do stands in two manual actions in the format of plan 0027, so the owner answers two questions: `first-publish` (the two accounts and a first `npm publish` of version `0.0.1` by hand, because npm sets up a trusted publisher only for a name that was published before) and `trusted-publishing` (the publisher settings on npmjs.com and pypi.org, the environment and a tag ruleset on GitHub, a dry run, and the tag `v0.1.0`). This is the third of the three plans the owner agreed to on 2026-12-01. It works when both scripts write a package with a given version whose `selfwind version` prints it, when the dry run of the workflow builds both packages and publishes nothing, and when, after the owner's two actions, the tag `v0.1.0` gives an `npm install --global selfwind` and a `pip install selfwind` that both print `0.1.0` for `selfwind version`.

## Read first

A builder reads Goal, Read first, How it runs and its own task. Nothing else.

- Code rules for every task:
  - TypeScript that Node 24 runs directly. No build step for the repo itself, no dependencies, nothing to install. Nothing checks the types, so write them right yourself.
  - Erasable syntax only: no `enum`, no `namespace`, no parameter properties, no decorators. Imports carry the `.ts` extension.
  - `scripts/wheel.py` uses the standard library of Python only, runs on Python 3.8 and newer, and keeps its four spaces of indent.
  - Tests use `node:test` and `node:assert/strict`. A test builds its fixtures in a fresh directory under `os.tmpdir()` and removes it. A test file imports nothing from another test file.
  - Each criterion has exactly one test. The task sections give every test name in full: use them as they stand. No other test name in that file contains the pattern of a criterion. Every rule of a task section is asserted in the test that stands in brackets behind it.
  - Child processes start from an argv array, never through a shell.
  - No secret-shaped literal in the repo, tests included. Everything is in English.
- Work rules for every task:
  - Cap every test run at 300 s. A test that hangs is a finding, not something to wait for.
  - Run your own test file in full before you reply: `test/build.test.ts` for t1, and `test/wheel.test.ts` once too, because the wheel carries what `scripts/build.ts` writes; `test/wheel.test.ts` for t2; `test/publish-workflow.test.ts` for t3. The driver runs the whole suite.
  - Never run `claude`, `npm`, `pip`, `python -m venv`, `gh`, `git tag`, `git push`, or `selfwind queue`, `selfwind start`, `selfwind daemon`, `selfwind run`, `selfwind session`, `selfwind plan` or `selfwind act`. No test does either. Nothing in this plan reaches the network: no task publishes, logs in or opens a web address.
  - The manual actions in How it runs are the owner's. Never do one of their steps, and never ask for a key.
  - Tests that exist change only in four places: in `test/build.test.ts` the tests `package json` and `build command` (t1), and in `test/wheel.test.ts` the tests `wheel information` and `wheel command` (t2), each as its task says. No other test that exists is changed, renamed or removed.
  - Every text under "Pinned lines" stays in its file exactly as it is, exactly once.
  - A pin needs a `find` text that stands exactly once in its file: the proof refuses one that stands twice. The task sections say which line each pin changes.
- Pinned lines, by file. Criteria of plans 0025 and 0026 change these texts, so they stay:
  - `scripts/build.ts`: `const COPIED = ['skills', 'README.md', 'LICENSE'];`, `.filter((name) => name.endsWith('.ts'))`, `made.bin = { selfwind: 'bin/selfwind.js' };`, `line.replace(IMPORT, '$1.js$2')`, `readdirSync(out).length > 0`, `return 2;`
  - `scripts/wheel.py`: `files = [("selfwind/__init__.py", f.read())]`, `selfwind = selfwind:main`, `digest, len(data))`, `(1980, 1, 1, 0, 0, 0)`, `return 2`
- The version rule, the same in both scripts:
  - A version that a script is given is three whole numbers with a dot between them, and no number has a zero in front of another digit: `0.1.0`, `1.20.3`.
  - These eight texts are refused: `1.2`, `1.2.3.4`, `v1.2.3`, `1.2.3-beta.1`, `01.2.3`, `1.2.x`, the text `1.2.3` with a line break at its end, and the empty text.
  - The line for a refused version is `the version is not three numbers with dots between them: <version>`.
- What exists, read on 2026-12-02 with plan 0028 as the last plan on main:
  - `scripts/build.ts` exports `toJs(code)` and `build(root, out)`. `build` copies the fields of its list `FIELDS` (`name`, `version`, `type`, `license`, `engines`) from the `package.json` of the root into the `package.json` of the package and adds `bin`. Its `main` prints `usage: node scripts/build.ts <folder>` on stderr and returns 2 unless it gets exactly one argument that does not start with `--`; a throw of `build` it prints on stderr, and it returns 1. On success it prints `built <n> files of code in <folder>`.
  - `scripts/wheel.py`: `main(args)` prints `usage: python scripts/wheel.py <folder>` and returns 2 unless it gets exactly one argument that does not start with `--`. It reads the `package.json` one folder above its own and refuses a `version` there that is not numbers with dots between them, with `the version of package.json is no version for pip: <version>` and exit 1, before anything else. `files_of(package)` starts `node scripts/build.ts <a temporary folder>` and writes a `METADATA` of five lines.
  - `package.json` of the repo holds `name`, `version` (`0.0.0`), `private` (true), `type`, `license`, `bin`, `engines` and `scripts`.
  - `selfwind version` prints the `version` of the `package.json` next to its own code: in a package, that of the package.
  - `test/build.test.ts` has 13 tests and builds one package in its `before`, into `<top>/node_modules/selfwind` (`pkg`). Its helpers are `filesIn`, `codeOfRepo`, `run` and `fromPackage`.
  - `test/wheel.test.ts` has 9 tests and makes one wheel in its `before`, unpacked into `site`. Its helpers are `py`, `filesIn`, `START` and `skip`. Its test `python needed` runs the file once more with the pattern `^(wheel|starter|no node|ctrl c)` and counts eight skipped tests, so the name of a new test does not start with one of those four words.
  - The repo has no folder `.github/` yet. `.gitattributes` gives every text file line ends of `\n`. The suite is `node --test test/*.test.ts`, so a new file in `test/` is part of it.
  - `origin` is `https://github.com/leonx03/selfwind`, a public repo.
- What the workflow leans on. This was written from memory on 2026-12-02 and not looked up, because the session that planned this had no network; so were the major versions of the actions that t3 names:
  - `on.push.tags` takes patterns in which `[0-9]` is one digit and `+` means one or more of what stands before it. `v[0-9]+.[0-9]+.[0-9]+` matches `v0.1.0` and not `v1.2` or `v1.2.3-rc1`.
  - `workflow_dispatch` gives the workflow a button Run workflow on the Actions page. Its input reaches the workflow as `inputs.version`, which is empty for a pushed tag. `github.ref_name` is the name of the tag, `v0.1.0`.
  - The commands of a `run` step run in `bash -e`: the first one that fails ends the step and the job. A line `NAME=value` added to the file `$GITHUB_ENV` sets `NAME` for the later steps of the job, not for the step that writes it.
  - A job whose `needs` job failed or was skipped is skipped too.
  - `permissions` on a job replaces the `permissions` of the workflow for that job. Only a job with `id-token: write` can ask GitHub for an identity token.
  - Trusted publishing: inside `npm publish`, an npm of 11.5.1 or newer trades the identity token of the job for a short right to publish and adds provenance, with nothing set. The Node 24 of `actions/setup-node` brings such an npm. `pypa/gh-action-pypi-publish@release/v1` does the same for PyPI, uploads every file in `dist/` and adds attestations. Each site checks the owner, the repo, the file name of the workflow and the environment of the job.
  - npm refuses a publish with provenance when `repository.url` of the package is not the repo the workflow runs in.

## Tasks

```json
[
  {"id":"t1","checkpoint":"c1","title":"scripts/build.ts takes a version, and the package carries the description and the repository of the repo","owns":["scripts/build.ts","package.json","test/build.test.ts"],"waits":[],"why":""},
  {"id":"t2","checkpoint":"c1","title":"scripts/wheel.py takes a version and hands it on, and the wheel names its summary and its repository","owns":["scripts/wheel.py","test/wheel.test.ts"],"waits":["t1"],"why":"The wheel script hands the version to scripts/build.ts as its last argument and reads the description and the repository of package.json, and t1 writes both."},
  {"id":"t3","checkpoint":"c1","title":"The workflow that builds on a tag or by hand, and publishes on a tag only","owns":[".github/workflows/publish.yml","test/publish-workflow.test.ts"],"waits":[],"why":""}
]
```

### t1

`package.json`, `scripts/build.ts` and `test/build.test.ts` change, and nothing else.

`package.json` of the repo gets two fields, and nothing else in it changes. (`root fields`)

- `description` is `An open-source software factory you attach to an existing repo.`, the first sentence of the README. It is one line.
- `repository` is the record with `type` `git` and `url` `https://github.com/leonx03/selfwind`, with `type` first and `url` last, so the line of the `url` ends without a comma. The `url` stands on a line of its own: exactly one line of the file, with the spaces at its ends cut off, is `"url": "https://github.com/leonx03/selfwind"`. (`root fields`)
- `version` stays `0.0.0` and `private` stays `true`.

`scripts/build.ts`: `build(root: string, out: string, version?: string): { files: number }`.

- Without a version it does what it does today: the package gets the version of the `package.json` of the root. (`given version`)
- With a version, the `package.json` of the package holds that version. Every other field of it and every other file of the package are the same as without one. (`given version`)
- From such a package in a folder `node_modules`, `bin/selfwind.js version` prints the given version and exits 0. (`given version`)
- `node scripts/build.ts <folder> <version>` does this for this repo, prints `built <n> files of code in <folder>` as today and exits 0. (`given version`)
- A given version that breaks the version rule of Read first makes `build` throw an error whose message is the line of that rule, before it makes or writes anything: the folder `out` is not there afterwards. (`bad version`)
- The command then prints that line on stderr and nothing on stdout, exits 1 and makes no folder. (`bad version`)
- The `package.json` of the package holds `name`, `version`, `description`, `type`, `license`, `repository` and `engines` as the repo has them, and `bin` as today. It holds no other field. (`package json`)
- The usage line is `usage: node scripts/build.ts <folder> [version]`. It is printed on stderr, with nothing on stdout and exit code 2, when the command gets no argument, more than two, or a first argument that starts with `--`. (`build command`)

`test/build.test.ts`, the two tests that change:

- `package json`: the record it compares with gets `description: repo.description` and `repository: repo.repository`, and the test also asserts that the `repository.url` of the package is `https://github.com/leonx03/selfwind`. Its name becomes the one below.
- `build command`: the usage text it looks for becomes the new line, and its argument lists become `[]`, `['a', '1.2.3', 'c']`, `['--help']` and `['--help', '1.2.3']`. Everything else in it stays. Its name becomes the one below.

The three new tests:

- `given version` builds with `build(ROOT, <a fresh folder>/node_modules/selfwind, '1.2.3')`. It compares the `package.json` of that package with the one of `pkg`: equal but for `version`, which is `1.2.3`. `filesIn` of both are equal, and every file but `package.json` has the same bytes. It starts `bin/selfwind.js version` of that package and sees `1.2.3` and a line break on stdout and exit code 0. Then it starts the command with a folder and `4.5.6`: exit code 0, the line `built ...` on stdout, and `4.5.6` in the `package.json` of that folder.
- `bad version` calls `build(ROOT, out, text)` for each of the eight refused texts of Read first, sees the throw with the line for that text, and sees that `out` is not there. Then it starts the command with a folder and `1.2`, and with a folder and `v1.2.3`: exit code 1, the line and a line break as the whole stderr, an empty stdout, and no folder.
- `root fields` reads the `package.json` of the repo: `description` is a text of one line that is not empty, `repository` is exactly the record above, `private` is true and `version` is `0.0.0`. It also reads the file as text, with `\r\n` read as `\n`, and sees that exactly one of its lines, with the spaces at its ends cut off, is `"url": "https://github.com/leonx03/selfwind"`.

The test names in `test/build.test.ts`:

- `package json: the package has the name, the version, the description, the type, the license, the repository and the engines of the repo, and its bin is bin/selfwind.js`
- `build command: node scripts/build.ts with a folder, or with a folder and a version, makes the package and says so, and with anything else it prints its usage`
- `given version: with a version as its last argument the package carries that version and prints it, and without one the version of the repo`
- `bad version: a version that is not three numbers with dots between them is refused, and no folder is made`
- `root fields: the package.json of the repo names its description and its repository, stays private and stays at version 0.0.0`

The pins change these lines:

- `build-version`: the line of `scripts/build.ts` that puts the given version into the `package.json` of the package.
- `build-bad-version`: the line of `scripts/build.ts` that tests the shape of a version.
- `build-page-fields`: the line of the list `FIELDS`.
- `build-usage`: the line of the constant `USAGE`.
- `root-fields`: the line of the `url` in `package.json`.

### t2

`scripts/wheel.py` and `test/wheel.test.ts` change, and nothing else. The wheel script reads `description` and `repository` of `package.json`, which t1 wrote.

`scripts/wheel.py`: `python scripts/wheel.py <folder> [version]`.

- The usage line is `usage: python scripts/wheel.py <folder> [version]`. It is printed on stderr, with nothing on stdout and exit code 2, when the command gets no argument, more than two, or a first argument that starts with `--`. (`wheel command`)
- Without a version it does what it does today, with the new `METADATA` below. The check of the version of `package.json` and its line stay, and that check still comes before anything else of `package.json` is read. (`wheel command`, in the assertions that test has today)
- A version argument that breaks the version rule of Read first is refused first: the line of that rule on stderr, nothing on stdout, exit code 1, and no folder is made. (`bad version`)
- That check comes before the script looks for node: with a PATH that holds no node, the line is still the line of the version rule. (`bad version`)
- With a version, the wheel is `selfwind-<version>-py3-none-any.whl`, its folder of information is `selfwind-<version>.dist-info`, `METADATA` says `Version: <version>`, and `RECORD` ends with the line `selfwind-<version>.dist-info/RECORD,,`. (`given version`)
- With a version, the script starts `scripts/build.ts` with the folder and that version, so `selfwind/js/package.json` in the wheel holds it, and the starter of the wheel prints it for `version`. (`given version`)
- Without a version, the wheel carries the version of the `package.json` of the repo, as today: in its name, in the line `Version:` of `METADATA`, and in `selfwind/js/package.json`, which has the same bytes as the `package.json` that `build(ROOT, <folder>)` writes without a version. Its starter prints that version for `version`. (`given version`)
- `METADATA` is exactly these seven lines, each with a line break at its end: `Metadata-Version: 2.1`, `Name: selfwind`, `Version: <version>`, `Summary: <the description of package.json>`, `License: <the license of package.json>`, `Project-URL: Repository, <the url of repository of package.json>`, `Requires-Python: >=3.8`. (`wheel information`)

`test/wheel.test.ts`, the two tests that change:

- `wheel information`: the text it compares `METADATA` with becomes the seven lines above, with the description and the `repository.url` read from the `package.json` of the repo, and the test also asserts that one line of `METADATA` is `Project-URL: Repository, https://github.com/leonx03/selfwind`. Its name becomes the one below.
- `wheel command`: the usage text becomes the new line, and its argument lists become `[]`, `['a', '1.2.3', 'c']` and `['--help']`. Everything else in it stays. Its name becomes the one below.

The two new tests, both with `{ skip }` as the other tests that need Python:

- `given version` starts the script in `top` with the folder `tagged` and `1.2.3`: exit code 0, and the folder holds the one file `selfwind-1.2.3-py3-none-any.whl`. It unpacks that wheel as `before` does. The unpacked folder holds `selfwind` and `selfwind-1.2.3.dist-info` at its top, a line of `METADATA` is `Version: 1.2.3`, `selfwind/js/package.json` holds the version `1.2.3`, `RECORD` ends with its line above, and the starter run with `START` and `version` prints `1.2.3`. Then it looks at the path without a version, on the wheel that `before` made with the folder `dist` alone and unpacked into `site`: `dist` still holds the one file `selfwind-<the version of the repo>-py3-none-any.whl`, a line of the `METADATA` in `site` is `Version: <the version of the repo>`, `selfwind/js/package.json` in `site` holds the version of the repo and has the same bytes as the `package.json` in `js`, which `before` built with `build(ROOT, js)` and no version, and the starter of `site` run with `START` and `version` prints the version of the repo.
- `bad version` starts the script with the folder `refused` and each of the eight refused texts of Read first: exit code 1, a stderr that starts with `the version is not three numbers with dots between them: `, an empty stdout, and no folder `refused`. Then once more with `1.2` and the PATH `empty`: the stderr, trimmed, is the line for `1.2`.

The test names in `test/wheel.test.ts`:

- `wheel information: METADATA names selfwind with the version, the description, the license and the repository of package.json, WHEEL says any Python 3, and the entry point is the command selfwind`
- `wheel command: without a folder, or with more than a folder and a version, it prints its usage, and it refuses a version of package.json that pip does not take and a PC without node`
- `given version: with a version as its last argument the wheel, its METADATA and the JavaScript in it carry that version and the starter prints it, and without one they carry the version of the repo`
- `bad version: a version argument that is not three numbers with dots between them is refused before node is looked for, and no folder is made`

The pins change these lines:

- `wheel-version`: the line of the `subprocess.check_call` call, the call that runs `node scripts/build.ts`. Keep that call on one line, with the given version among its arguments, so the pin takes the version out of that line.
- `wheel-bad-version`: the line that tests the shape of a version argument.
- `wheel-page-fields`: the line that holds the text of `METADATA`.
- `wheel-usage`: the line of the constant `USAGE`.

### t3

`.github/workflows/publish.yml` and `test/publish-workflow.test.ts` are new. You cannot run the workflow and you do not try: its first real run is the owner's dry run on GitHub. So write it exactly by these rules.

The repo has no reader for YAML and gets none. The test reads the file as lines, with `\r\n` read as `\n`. A job is the lines from its name line, two spaces deep under `jobs:`, to the next such line or the end of the file. A command line is a line of a `run: |` block. A comment that starts with a space and `#` is cut off before a line is compared.

The file as a whole:

- It is indented with spaces only, an even number on every line, and holds no tab. (`starts on`)
- Its top-level keys are `name`, `on`, `permissions`, `env` and `jobs`, in this order, and the first line is `name: publish`. (`starts on`)
- `on` holds exactly `push` and `workflow_dispatch`. `push` holds exactly `tags`, with the one item `'v[0-9]+.[0-9]+.[0-9]+'` in single quotes. (`starts on`)
- `workflow_dispatch` holds `inputs` with the one input `version`, which has `required: true`, `type: string` and a `description` in single quotes that holds the words `Nothing is published`. (`starts on`)
- No line of the file starts, trimmed, with `branches`, `paths`, `pull_request`, `schedule` or `release:`. (`starts on`)
- The `permissions` of the workflow hold the one line `contents: read`. (`identity token`)
- The `env` of the workflow holds the one line `REF: ${{ inputs.version || github.ref_name }}`. (`tag version`)
- `jobs` holds exactly `build`, `pypi` and `npm`, in this order, and each has the line `runs-on: ubuntu-latest`. (`pypi first`)
- Every `run` key is written `run: |`, with its commands on the lines below it, so no command is read as YAML. No command line holds `${{`. (`tag version`)
- No line holds `always()` or `continue-on-error`. (`pypi first`)
- No line, a comment included, holds one of these texts, in any case of letters: `secrets.`, `password`, `auth_token`, `authtoken`, `npm_token`. (`stored key`)

The job `build`:

- It has no `needs`, no `if`, no `environment` and no `permissions`. (`dry run` for `needs` and `if`, `release environment`, `identity token`)
- Its `uses` lines are, in this order: `actions/checkout@v5`, `actions/setup-node@v5`, `actions/setup-python@v6`, `actions/upload-artifact@v5`, `actions/upload-artifact@v5`. (`same files`)
- The checkout has `persist-credentials: false`, the Node is `node-version: 24`, and the Python is `python-version: '3.x'`. (`same files`)
- Its command lines are exactly these ten, in this order, in three `run` blocks that stand between the Python step and the first upload. (`checked install`)
  1. `echo "VERSION=${REF#v}" >> "$GITHUB_ENV"`
  2. `node scripts/build.ts out/package "$VERSION"`
  3. `mkdir -p out/npm`
  4. `npm pack ./out/package --pack-destination out/npm`
  5. `npm install --global --prefix out/prefix "./out/npm/selfwind-$VERSION.tgz"`
  6. `test "$(out/prefix/bin/selfwind version)" = "$VERSION"`
  7. `python scripts/wheel.py out/wheel "$VERSION"`
  8. `python -m venv out/venv`
  9. `out/venv/bin/pip install "out/wheel/selfwind-$VERSION-py3-none-any.whl"`
  10. `test "$(out/venv/bin/selfwind version)" = "$VERSION"`
- Command 1 is the only command of its block, because a value written to `$GITHUB_ENV` reaches only the later steps. Commands 2 to 6 are the second block and commands 7 to 10 the third. (`tag version` for the first block, `checked install` for the other two)
- Commands 1, 2 and 7 stand in the file as they are written here. (`tag version`)
- The first upload has `name: npm`, `path: out/npm/*.tgz` and `if-no-files-found: error`. The second has `name: wheel`, `path: out/wheel/*.whl` and `if-no-files-found: error`. (`same files`)

The job `pypi`:

- It has `needs: build` and the line `if: github.event_name == 'push'`. That is the only line of the file that starts, trimmed, with `if:`. (`dry run`)
- It has the line `environment: release # the pending publisher on pypi.org names this environment`. (`release environment`)
- Its `permissions` hold the one line `id-token: write`. (`identity token`)
- Its `uses` lines are `actions/download-artifact@v6`, with `name: wheel` and `path: dist`, and then `pypa/gh-action-pypi-publish@release/v1`, which is the last line of the job and has no `with`. It has no `run` block. (`same files`)

The job `npm`:

- It has `needs: pypi` and no `if`: a start by hand skips `pypi`, and a job whose needed job was skipped is skipped. (`pypi first` for `needs`, `dry run` for the missing `if`)
- It has the line `environment: release # the trusted publisher on npmjs.com names this environment`. (`release environment`)
- Its `permissions` hold the one line `id-token: write`. That line stands exactly twice in the file: once in `pypi` and once in `npm`. (`identity token`)
- Its `uses` lines are `actions/setup-node@v5`, with `node-version: 24`, and `actions/download-artifact@v6`, with `name: npm` and `path: tarball`. Its one command line is `npm publish ./tarball/*.tgz`. (`same files`)
- Neither `pypi` nor `npm` holds `actions/checkout` or the text `scripts/`: they publish the files the build job made and run no code of the repo. (`same files`)

The test names in `test/publish-workflow.test.ts`:

- `starts on: a pushed tag of three numbers and a start from the Actions page, and nothing else`
- `dry run: a start from the Actions page runs the build job and no publish job`
- `pypi first: the npm job waits for the PyPI job, the PyPI job for the build job, and nothing lets a job go on after a failure`
- `identity token: only the two publish jobs may ask GitHub for one, and every other permission is to read the repo`
- `stored key: the workflow names no secret, no password and no token of a registry`
- `release environment: both publish jobs run in the environment release, and the build job in none`
- `tag version: the build job takes the version from the tag without its v, or from the input, and hands it to both scripts`
- `checked install: the build job installs each package and stops when its selfwind version prints another version`
- `same files: the publish jobs take the files the build job made, and neither checks out the repo`

The pins change these lines. Each stands once in the file as the rules above give it:

- `wf-trigger`: the line of the tag pattern.
- `wf-dry-run`: the line that starts with `if:`.
- `wf-order`: the line `needs: pypi`.
- `wf-token`: the line `contents: read`, which becomes `id-token: write`.
- `wf-no-secret`: the line `npm publish ./tarball/*.tgz`.
- `wf-environment`: the `environment` line of the job `npm`. The two `environment` lines differ only by their comment, so the `find` text holds part of the comment.
- `wf-version`: the line of command 1.
- `wf-checked`: the line of command 6.
- `wf-same-files`: the line `path: dist`.

## Checkpoints

```json
[
  {"id":"c1","title":"Both packages take their version from a tag, and a workflow publishes them","delivers":"`node scripts/build.ts <folder> <version>` and `python scripts/wheel.py <folder> <version>` write the npm package and the wheel with that version, a description and the address of the repo, while `package.json` stays `0.0.0`. `.github/workflows/publish.yml` builds and checks both on a tag `v<number>.<number>.<number>` or by hand, and publishes on a tag only: PyPI first, then npm, with no stored key.","use":["node","--test","--test-name-pattern","given version","test/wheel.test.ts"],"status":"done","commit":"499527e2d60958e6a3e9021efdc15d9124c3e207","evidence":"2026-12-02T09:43:35.349Z: 18 of 18 criteria proved. Tokens 2961272, wall clock 721 s, human touches 2. Levels: t1 sonnet/medium, t2 haiku/high, t3 sonnet/medium, reviewer sonnet/high."}
]
```

## How it runs

1. One checkpoint with three tasks. t1 and t3 are built side by side: t3 writes a workflow and a test that reads it as text, and needs no file of t1. t2 goes after t1, because the wheel script hands the version on to `scripts/build.ts` and reads the two new fields of `package.json`.
2. The driver does the rest in its fixed order: build each task in a scratch worktree, promote the files the task owns, prove the criteria, have a fresh reviewer with no write tools read the diff, run the `use` command, commit.
3. The `use` command is the test `given version` of `test/wheel.test.ts`. It starts the real `python scripts/wheel.py <folder> 1.2.3`, which starts the real `node scripts/build.ts <folder> 1.2.3`, unpacks the wheel, and runs its starter with `version`, which has to print `1.2.3`. That is the part of the goal a PC can show: both packages built with a given version. It needs Python on the PC that runs it; without one the test is skipped.
4. The workflow itself runs for the first time on GitHub, after the ship, in the dry run of the action `trusted-publishing`. No task and no test can run it before that.
5. The two manual actions below are the owner's. Selfwind asks one question about each as soon as this plan is written; the answer `script it` writes them to `plans/0029-publish-selfwind-to-npm-and-pypi-when.actions.json`. The owner starts them after the ship, in a terminal of their own, in the clone on `main`: first `selfwind act 0029-publish-selfwind-to-npm-and-pypi-when first-publish`, then the same with `trusted-publishing`. With `--dry-run` the command prints the steps and runs nothing.
6. `first-publish` logs in to npm and ends with `npm logout`. `trusted-publishing` logs in nowhere. Its dry run stands before the tag, so the workflow has run once before anything is published. Its push of the tag is marked destructive and asks `y/N` first.
7. The push stands in the same action as the setup on npmjs.com because, as the goal says, an npm trusted publisher that is not used within 2 days expires.
8. The pushed tag `v0.1.0` starts the workflow: `build`, then `pypi`, then `npm`. After it, `npm install --global selfwind` and `pip install selfwind` give a `selfwind version` that prints `0.1.0`.

```actions
[
  {"id": "first-publish", "what": "After plan 0029 has shipped: make an npm account and a PyPI account with two-factor login if they are not there yet, build Selfwind 0.0.1 from this clone and publish it to npm by hand.", "why": "Only the owner can make the accounts and log in to npm, and npm sets up a trusted publisher only for a name that was published before.", "steps": [{"kind": "open", "url": "https://www.npmjs.com/signup", "fill": [{"field": "Account", "value": "sign up, or log in if you have one"}, {"field": "Two-factor authentication", "value": "turn it on in the account settings"}]}, {"kind": "open", "url": "https://pypi.org/account/register/", "fill": [{"field": "Account", "value": "register, or log in if you have one"}, {"field": "Two-factor authentication", "value": "turn it on and save the recovery codes"}]}, {"kind": "run", "command": ["node", "scripts/build.ts", ".selfwind/first-publish", "0.0.1"]}, {"kind": "run", "command": ["npm", "login"], "login": true}, {"kind": "run", "command": ["npm", "publish", "./.selfwind/first-publish"], "destructive": true}, {"kind": "run", "command": ["npm", "logout"], "logout": true}]},
  {"id": "trusted-publishing", "what": "After first-publish: let npm and PyPI trust the workflow publish.yml of leonx03/selfwind, let only tags v* use the environment release and only the owner make such a tag, run the workflow once by hand as a dry run, then tag main as v0.1.0 and push the tag, which publishes Selfwind 0.1.0.", "why": "Only the owner can change the settings of the npm package, of the PyPI account and of the GitHub repo, and pushing the tag is the owner's decision to publish.", "steps": [{"kind": "open", "url": "https://www.npmjs.com/package/selfwind/access", "fill": [{"field": "Trusted Publisher", "value": "GitHub Actions"}, {"field": "Organization or user", "value": "leonx03"}, {"field": "Repository", "value": "selfwind"}, {"field": "Workflow filename", "value": "publish.yml"}, {"field": "Environment name", "value": "release"}]}, {"kind": "open", "url": "https://pypi.org/manage/account/publishing/", "fill": [{"field": "Add a new pending publisher", "value": "GitHub"}, {"field": "PyPI Project Name", "value": "selfwind"}, {"field": "Owner", "value": "leonx03"}, {"field": "Repository name", "value": "selfwind"}, {"field": "Workflow name", "value": "publish.yml"}, {"field": "Environment name", "value": "release"}]}, {"kind": "open", "url": "https://github.com/leonx03/selfwind/settings/environments/new", "fill": [{"field": "Name", "value": "release"}, {"field": "Deployment branches and tags", "value": "Selected branches and tags, with one rule of the type Tag and the pattern v*"}, {"field": "Required reviewers", "value": "off"}]}, {"kind": "open", "url": "https://github.com/leonx03/selfwind/settings/rules", "fill": [{"field": "New ruleset", "value": "New tag ruleset"}, {"field": "Ruleset name", "value": "release tags"}, {"field": "Enforcement status", "value": "Active"}, {"field": "Bypass list", "value": "Repository admin"}, {"field": "Target tags", "value": "Include by pattern v*"}, {"field": "Rules", "value": "Restrict creations, Restrict updates and Restrict deletions"}]}, {"kind": "open", "url": "https://github.com/leonx03/selfwind/actions/workflows/publish.yml", "fill": [{"field": "Run workflow, Use workflow from", "value": "main"}, {"field": "version", "value": "0.1.0"}, {"field": "Go on only when", "value": "the job build is green and the jobs pypi and npm are skipped"}]}, {"kind": "run", "command": ["git", "fetch", "origin", "main"]}, {"kind": "run", "command": ["git", "tag", "v0.1.0", "origin/main"]}, {"kind": "run", "command": ["git", "push", "origin", "v0.1.0"], "destructive": true}]}
]
```

## The proof

```json
[
  {"id":"build-version","task":"t1","claim":"With a version as its last argument scripts/build.ts writes a package that carries that version and prints it for selfwind version.","test":["node","--test","--test-name-pattern","given version","test/build.test.ts"],"mutation":{"file":"scripts/build.ts","intent":"Write the version of the repo into the package also when a version is given.","find":"if (version !== undefined) made.version = version;","replace":"if (version !== undefined) made.version = pkg.version;"},"status":"passed","evidence":"2026-12-02T09:42:54.571Z test 518 ms, changed run exit 1"},
  {"id":"build-bad-version","task":"t1","claim":"scripts/build.ts refuses a version that is not three numbers with dots between them and makes no folder.","test":["node","--test","--test-name-pattern","bad version","test/build.test.ts"],"mutation":{"file":"scripts/build.ts","intent":"Take any text as a version.","find":"!VERSION.test(version)","replace":"false"},"status":"passed","evidence":"2026-12-02T09:42:55.246Z test 403 ms, changed run exit 1"},
  {"id":"build-page-fields","task":"t1","claim":"The package.json of the package carries the description and the repository of the repo.","test":["node","--test","--test-name-pattern","package json","test/build.test.ts"],"mutation":{"file":"scripts/build.ts","intent":"Leave the repository out of the package.","find":"'repository', 'engines'","replace":"'engines'"},"status":"passed","evidence":"2026-12-02T09:42:55.659Z test 197 ms, changed run exit 1"},
  {"id":"build-usage","task":"t1","claim":"The usage of scripts/build.ts names the optional version.","test":["node","--test","--test-name-pattern","build command","test/build.test.ts"],"mutation":{"file":"scripts/build.ts","intent":"Print the usage without the version.","find":"const USAGE = 'usage: node scripts/build.ts <folder> [version]';","replace":"const USAGE = 'usage: node scripts/build.ts <folder>';"},"status":"passed","evidence":"2026-12-02T09:42:56.654Z test 603 ms, changed run exit 1"},
  {"id":"root-fields","task":"t1","claim":"The package.json of the repo names its description and the repository https://github.com/leonx03/selfwind, and stays private at version 0.0.0.","test":["node","--test","--test-name-pattern","root fields","test/build.test.ts"],"mutation":{"file":"package.json","intent":"Name another repository in the package.json of the repo.","find":"\"url\": \"https://github.com/leonx03/selfwind\"","replace":"\"url\": \"https://github.com/leonx03/other\""},"status":"passed","evidence":"2026-12-02T09:42:57.061Z test 202 ms, changed run exit 1"},
  {"id":"wheel-version","task":"t2","claim":"With a version as its last argument scripts/wheel.py writes a wheel whose name, METADATA and JavaScript carry that version, and whose starter prints it.","test":["node","--test","--test-name-pattern","given version","test/wheel.test.ts"],"mutation":{"file":"scripts/wheel.py","intent":"Start scripts/build.ts without the given version.","find":"js, version], stdout","replace":"js], stdout"},"status":"passed","evidence":"2026-12-02T09:42:59.543Z test 1270 ms, changed run exit 1"},
  {"id":"wheel-bad-version","task":"t2","claim":"scripts/wheel.py refuses a version argument that is not three numbers with dots between them before it looks for node, and makes no folder.","test":["node","--test","--test-name-pattern","bad version","test/wheel.test.ts"],"mutation":{"file":"scripts/wheel.py","intent":"Take any text as a version argument.","find":"if given is not None and not re.fullmatch(VERSION, given):","replace":"if False:"},"status":"passed","evidence":"2026-12-02T09:43:02.615Z test 1321 ms, changed run exit 1"},
  {"id":"wheel-page-fields","task":"t2","claim":"METADATA of the wheel names the description of the repo as its summary and the address of the repo as its repository.","test":["node","--test","--test-name-pattern","wheel information","test/wheel.test.ts"],"mutation":{"file":"scripts/wheel.py","intent":"Leave the address of the repo out of METADATA.","find":"Project-URL: Repository, %s\\n","replace":"Project-URL: Repository, %.0s\\n"},"status":"passed","evidence":"2026-12-02T09:43:04.081Z test 691 ms, changed run exit 1"},
  {"id":"wheel-usage","task":"t2","claim":"The usage of scripts/wheel.py names the optional version.","test":["node","--test","--test-name-pattern","wheel command","test/wheel.test.ts"],"mutation":{"file":"scripts/wheel.py","intent":"Print the usage without the version.","find":"USAGE = \"usage: python scripts/wheel.py <folder> [version]\"","replace":"USAGE = \"usage: python scripts/wheel.py <folder>\""},"status":"passed","evidence":"2026-12-02T09:43:06.244Z test 1453 ms, changed run exit 1"},
  {"id":"wf-trigger","task":"t3","claim":"The workflow starts on a pushed tag of three numbers and on a start by hand, and on nothing else.","test":["node","--test","--test-name-pattern","starts on","test/publish-workflow.test.ts"],"mutation":{"file":".github/workflows/publish.yml","intent":"Start on every tag that begins with v.","find":"'v[0-9]+.[0-9]+.[0-9]+'","replace":"'v*'"},"status":"passed","evidence":"2026-12-02T09:43:06.477Z test 113 ms, changed run exit 1"},
  {"id":"wf-dry-run","task":"t3","claim":"A start by hand runs the build job and no publish job.","test":["node","--test","--test-name-pattern","dry run","test/publish-workflow.test.ts"],"mutation":{"file":".github/workflows/publish.yml","intent":"Let the PyPI job run on a start by hand.","find":"if: github.event_name == 'push'","replace":"if: github.event_name == 'push' || github.event_name == 'workflow_dispatch'"},"status":"passed","evidence":"2026-12-02T09:43:06.772Z test 115 ms, changed run exit 1"},
  {"id":"wf-order","task":"t3","claim":"The npm job runs only after the PyPI job succeeded.","test":["node","--test","--test-name-pattern","pypi first","test/publish-workflow.test.ts"],"mutation":{"file":".github/workflows/publish.yml","intent":"Let the npm job wait for the build job instead of the PyPI job.","find":"needs: pypi","replace":"needs: build"},"status":"passed","evidence":"2026-12-02T09:43:07.036Z test 131 ms, changed run exit 1"},
  {"id":"wf-token","task":"t3","claim":"Only the two publish jobs may ask GitHub for an identity token.","test":["node","--test","--test-name-pattern","identity token","test/publish-workflow.test.ts"],"mutation":{"file":".github/workflows/publish.yml","intent":"Give every job the right to ask GitHub for an identity token.","find":"contents: read","replace":"id-token: write"},"status":"passed","evidence":"2026-12-02T09:43:07.295Z test 121 ms, changed run exit 1"},
  {"id":"wf-no-secret","task":"t3","claim":"The workflow names no stored secret, password or registry token.","test":["node","--test","--test-name-pattern","stored key","test/publish-workflow.test.ts"],"mutation":{"file":".github/workflows/publish.yml","intent":"Hand the npm publish a stored secret.","find":"npm publish ./tarball/*.tgz","replace":"npm publish ./tarball/*.tgz --token ${{ secrets.NPM_TOKEN }}"},"status":"passed","evidence":"2026-12-02T09:43:07.544Z test 124 ms, changed run exit 1"},
  {"id":"wf-environment","task":"t3","claim":"Both publish jobs run in the environment release, and the build job in none.","test":["node","--test","--test-name-pattern","release environment","test/publish-workflow.test.ts"],"mutation":{"file":".github/workflows/publish.yml","intent":"Run the npm job in an environment of another name.","find":"environment: release # the trusted publisher","replace":"environment: other # the trusted publisher"},"status":"passed","evidence":"2026-12-02T09:43:07.780Z test 117 ms, changed run exit 1"},
  {"id":"wf-version","task":"t3","claim":"The build job hands both scripts the version of the tag without its v, or the version of the input.","test":["node","--test","--test-name-pattern","tag version","test/publish-workflow.test.ts"],"mutation":{"file":".github/workflows/publish.yml","intent":"Hand the scripts the name of the tag with its v.","find":"echo \"VERSION=${REF#v}\"","replace":"echo \"VERSION=${REF}\""},"status":"passed","evidence":"2026-12-02T09:43:08.085Z test 163 ms, changed run exit 1"},
  {"id":"wf-checked","task":"t3","claim":"The build job installs each package and stops when its selfwind version prints another version.","test":["node","--test","--test-name-pattern","checked install","test/publish-workflow.test.ts"],"mutation":{"file":".github/workflows/publish.yml","intent":"Let the build job pass when the installed npm package prints another version.","find":"test \"$(out/prefix/bin/selfwind version)\" = \"$VERSION\"","replace":"true"},"status":"passed","evidence":"2026-12-02T09:43:08.376Z test 143 ms, changed run exit 1"},
  {"id":"wf-same-files","task":"t3","claim":"The publish jobs publish the files the build job made and checked, and run no code of the repo.","test":["node","--test","--test-name-pattern","same files","test/publish-workflow.test.ts"],"mutation":{"file":".github/workflows/publish.yml","intent":"Download the wheel into a folder the publish step does not read.","find":"path: dist","replace":"path: other"},"status":"passed","evidence":"2026-12-02T09:43:08.638Z test 138 ms, changed run exit 1"}
]
```

`find` and `replace` start empty. Each builder chooses the one line that carries out the intent, as its task section names it, tries its pins with the pins command and hands them in with its reply.

## Review and hand over

The reviewer gets the checkpoint's records and the diff, and answers:

- Does each test really test its claim, and does each pin match its intent and change behaviour?
- Did anything change outside the owned files, the README included?
- Is anything secret-shaped in the diff?
- Does every text under "Pinned lines" still stand exactly once in its file?
- Did the tests that exist change only in the four places Read first names?
- Does any test start `npm`, `pip`, `gh`, `git tag`, `git push` or anything that reaches the network, and does any test leave a directory behind?
- Does the workflow follow every rule of t3 line for line: the ten commands, the three jobs, the two `id-token: write` lines, the one `if:` line, and no `${{` in a command?

Hand over: the plan file and git are the whole state.

- Answer the two questions with `script it`.
- After the ship, run the two actions in their order, as How it runs says.
- When the workflow of the tag is green, check with `npm install --global selfwind` and `pip install selfwind`: `selfwind version` prints `0.1.0` from both.
- If one publish job fails after the other went through, fix the cause and choose Re-run failed jobs on the page of that run; PyPI does not take the same version twice, so do not push the tag again.

Not checked, because this session had no network. The dry run is the first check of the build job, and the tag `v0.1.0` is the first check of the two publish jobs:

- The major versions of the actions (`actions/checkout@v5`, `actions/setup-node@v5`, `actions/setup-python@v6`, `actions/upload-artifact@v5`, `actions/download-artifact@v6`).
- The web addresses and the field names of the open steps. A page may name a field differently; the values are the ones to fill in.
- That 2 days is the time after which an unused npm trusted publisher expires. It is taken from the goal.
- Whether the ship can push a workflow file. GitHub refuses that push from a login without the scope `workflow`; if the ship fails on it, `gh auth refresh --scopes workflow` adds the scope.

Left out on purpose, with the reason:

- The install lines in the README. They come after the first real publish (issue #45).
- A long description on the page on PyPI, and `keywords`, `homepage` and `bugs` for npm. The goal asks for a description and the repository; the page on PyPI shows the summary and the link.
- The actions by commit hash. They are named by major version, because a hash written from memory would be a guess.
- A run of the test suite in the workflow. The tag is cut from `main`, which the factory proved, and the suite has run on Windows only.
- A YAML reader in the tests. The repo has no dependency, so the test reads lines; a file that GitHub cannot read shows in the dry run, which publishes nothing.
- An `if` on the job `npm`. It needs `pypi`, which a start by hand skips, and the environment `release` takes tags `v*` only.
- A tag with a zero in front of a number, such as `v01.2.3`. It starts the workflow, the build job refuses the version, and nothing is published.
- Version `0.0.1` on PyPI. Only npm needs a first publish by hand; PyPI takes a pending publisher for a name that is not there yet.
- The folder `.selfwind/first-publish` stays after the first publish. Git ignores it; remove it when you like.
- The settings on npmjs.com, pypi.org and GitHub. No test can see them: they are the owner's steps in `trusted-publishing`.

Next plans, in order. Each is planned when its turn comes:

1. The two install lines in the README, after the tag `v0.1.0` is published (issue #45).
