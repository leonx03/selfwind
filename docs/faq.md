# FAQ

## Why does the daemon skip my repo?

Because the repo's folder is not on the branch the repo ships to.

Each repo is on the daemon's list with one branch: the one that was checked out when you ran `selfwind repos add`. `selfwind repos` shows it. Before it starts anything for a repo, the daemon looks at which branch is checked out in that repo's folder. If that is another branch, or no branch at all (a detached HEAD), it starts nothing there: no plan is built, merged or released. The other repos on the list go on.

- See it: the daemon logs `skipped <path>: on <branch>, ships to <branch>` once. `selfwind status --all` shows `on <branch>, ships to <branch>: the daemon skips this repo` under that repo.
- Fix it: check the branch out again, for example `git switch main`. The daemon picks the repo up on its next look, within five minutes.
- Ship to another branch from now on: check that branch out, then run `selfwind repos remove` and `selfwind repos add` in the repo.
