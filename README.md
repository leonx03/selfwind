# Selfwind

An open-source software factory you attach to an existing repo. It keeps a board of work moving on its own, from a ready item to a released change, and stops for a human only when the decision is really theirs.

It is measured on three things: usage, time and autonomy.

**Status: checkpoint 1 of 7.** The loop is not built yet. What works today:

- `selfwind check <plan>` validates a plan file.
- `selfwind prove <plan> [checkpoint]` decides a plan's criteria. For each one it runs the test, applies a pinned one-line change that must make the test fail, and puts the file back.

The charter in [`AGENTS.md`](AGENTS.md) says what Selfwind is and the rules it is built by. The plan in [`plans/0001-the-loop.md`](plans/0001-the-loop.md) says what is built next.

## Try it

Needs Node 24 or newer. There is nothing to install.

```
node bin/selfwind.ts check plans/0001-the-loop.md
node bin/selfwind.ts prove plans/0001-the-loop.md c1
npm test
```

## License

[MIT](LICENSE)
