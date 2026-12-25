---
name: verify
description: Check what a change in single-file-core really does before committing it. Compares the saved pages and the fetches of the working tree with those of a commit, proves that a new test can fail, measures in real browsers the behaviour a fix relies on, and hands the change to the extension for a real save. Use after any change in core/, modules/ or processors/, and before saying that a change works or changes nothing else.
---

# Verify a change in core

A green `npm test` says that the cases somebody thought of pass. It does not say what else the
change did, whether the new test can fail, or whether browsers behave the way the fix assumes. Each
step below answers one of those questions. Use the ones the change needs, and say which you skipped.

## 1. What did the change do to saved pages?

Write a cases file outside `test/` (the runner takes every file of `test/capture/` for a suite):
the case of the fix, its neighbours (the same attribute on the other elements, the same value in a
stylesheet, an archive), and controls that must not change. The format is at the top of
`compare-captures.js`. Then, from the repository root:

```
deno run --allow-read --allow-write --allow-run --allow-env .claude/skills/verify/compare-captures.js <cases.js> --ref=HEAD --out=<directory>
```

It runs every case on the commit and on the working tree and prints, for each one, `same` or
`DIFFERENT`, the first difference in the saved page, the files of the archive, and how many times
each URL was fetched (`1 -> 0  CHANGED`). The commit is extracted with `git archive` into a
temporary directory: nothing is checked out. After a commit, use `--ref=<the parent>`.

- Every `DIFFERENT` line must be one you can explain. An unexpected one is the finding.
- A fetch that disappears or appears is a change of behaviour even when the saved page is the same.
- `--out` keeps the two saved pages of each case, to diff them in full.

## 2. Can the new test fail?

A suite that passes on the first run proves nothing (`REVIEW.md`). Run it without the fix, in ONE
command that breaks, measures and restores, so that an interruption cannot leave the tree broken:

```
cp core/index.js <scratch>/index.fixed && cp <scratch>/index.before core/index.js \
  && deno run --allow-read --allow-run test/run.js <suite> > <scratch>/control.txt 2>&1; \
  cp <scratch>/index.fixed core/index.js
```

Keep the copies outside the repository, and snapshot with file copies, never with `git checkout` or
`git stash`. Report how many checks fail without the fix. The ones that still pass are the controls:
make sure they are meant to be.

## 3. Do browsers do what the fix assumes?

When the change rests on a sentence such as "a browser loads nothing for this", measure it. Write a
cases file (format at the top of `request-log-server.js`) with a control that must produce a
request, then:

```
deno run --allow-net --allow-read .claude/skills/verify/request-log-server.js <cases.js> <port>
chrome --headless=new --user-data-dir=<fresh directory> --screenshot=<file> http://127.0.0.1:<port>/
firefox --headless -no-remote -profile <fresh directory> --screenshot <file> http://127.0.0.1:<port>/
```

Start the server again between the two browsers, to get one log for each. Every request is logged
with its case, its path and its destination. A second `(page)` line whose destination is not
`iframe` means that the browser fetched the page itself for the element. Chrome and Firefox differ
more often than expected: measure both, and write the versions and the result in the comment at the
top of the test.

## 4. The whole suite and the lint

```
npm test
npx eslint .
```

No scratch file may be in `test/capture/` or `test/sfz-harness/` while the suite runs.

## 5. In a real browser

The unit tests run on happy-dom, which is not a browser, and the extensions and the command line
tool use the release of core published on npm. To try the working tree in the extension without a
release, run `npm run dev` in `../single-file` or `../single-file-mv3` and follow the `verify` skill
of that repository. Do it for a change that only a browser can show (layout, fonts, shadow roots,
the content of a `template`), and restore `lib/` there afterwards.

## What this cannot do

- A capture here has no live document: the data that the content script collects (canvases, fonts
  in use, shadow roots, the frames) is empty unless the case supplies it.
- Every resource answers at once, so nothing that races in the field races here.
- The comparison shows differences between two versions of core, not whether either is right.
  Step 3 and step 5 are what tie a result to browsers.
