# Split `flows.spec.js` into independent files (L)

**Status:** done
**Category:** enhancement
**Blocked by:** None

**Value:** A failed test stops only its own subject, and one test can run alone.

**Problem:** `test/e2e/flows.spec.js` has 7,091 lines and 137 tests in serial mode. Many of them need the data of the
tests before them. After one failure, all later tests do not run, and nobody can start some of them alone.

## What

- Make one file for each subject, for example builder, sheet, inventory, party, initiative, Foundry and homebrew.
- Each file creates its own server data, account and characters. Use the helpers in `test/helpers`.
- Tests that build on each other stay together in one serial group. The group is as small as possible.
- Let the files run at the same time in the CI, with one server for each worker.

## Acceptance criteria

- [x] Each file passes alone and in any order.
- [x] All 137 tests are still there. No test is weaker, skipped or without its checks.
- [x] The run in the CI does not take longer than before. The ticket has both times.
- [x] `docs/DEVELOPING.md` and `CONTRIBUTING.md` explain how to run one subject.

## Result

- 17 files, one for each subject. `test/helpers/server.mjs` starts a server with empty storage for each file.
- 117 of the 137 tests run alone too. The other 20 are in eight small serial groups.
- A comparison with the old file shows: no line of a test is gone. 15 tests got lines that make their own data.
- A test that fails on purpose stops only itself. Before, it stopped all tests after it.
- `phone.spec.js` and `loads.spec.js` have servers of their own too.

| All browser tests of the server edition | Before | After |
|---|---|---|
| In the CI | 5:02 min | 2:12 min |

In the first run in the CI, WebKit did not react to a click on "Save" in the dialog "New effect". 54 tries in Chromium
with a slow processor showed no error, so the cause is not known. In WebKit and Firefox, the tests on a phone run one
after the other again. If the click gets lost once more, make a ticket for it.
