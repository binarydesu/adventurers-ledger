# Split `registerApi` by subject (M)

**Status:** done
**Category:** enhancement
**Blocked by:** None

**Value:** A reader finds a route and its rules in a file of its own.

**Problem:** `registerApi` in `server/api.js` is one function with 1,181 lines. All routes of accounts, characters,
parties, homebrew and settings share its local helpers.

## What

- Give each subject a module with its routes, for example accounts, characters, parties, encounters, homebrew and
  settings.
- Put the shared helpers, such as `requireUser`, `requireAdmin` and `limit`, into one object that the modules get.
- `server/api.js` keeps `registerApi` as the entry. `server/index.js` and `client/src/backend/static/ledger.js` call it
  as before.
- Move the code only. Change no behavior in the same commit.

## Acceptance criteria

- [x] No function in the new files is longer than 150 lines.
- [x] The addresses, the checks of the rights and the answers are the same. The tests in `test/server` pass without a
      change.
- [x] The static edition and the hosted edition build and pass their tests. The new files use only the Node functions of
      `node-shims.js`.
- [x] `docs/ARCHITECTURE.md` and `CONTRIBUTING.md` name the new files.

## Result

- `registerApi` has 60 lines. Eight new files have the routes, and `server/api-helpers.js` has the shared helpers.
- The longest new function has 125 lines. A comparison of the lines shows: only the frame around the code is new.
- It did not need the linter of ticket 09. A script looked for unknown names.
- All tests pass without a change: 1,696 in Node, 158 for the server edition, 35 for the static edition and 55 for the
  hosted edition.
