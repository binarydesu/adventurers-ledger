# Split `flows.spec.js` into independent files (L)

**Status:** ready-for-agent
**Category:** enhancement
**Blocked by:** None

**Value:** A failed test stops only its own subject, and one test can run alone.

**Problem:** `test/e2e/flows.spec.js` has 7,091 lines and 137 tests in serial mode. Many of them need the data of the
tests before
them. After one failure, all later tests do not run, and nobody can start some of them alone.

## What

- Make one file for each subject, for example builder, sheet, inventory, party, initiative, Foundry and homebrew.
- Each file creates its own server data, account and characters. Use the helpers in `test/helpers`.
- Tests that build on each other stay together in one serial group. The group is as small as possible.
- Let the files run at the same time in the CI, with one server for each worker.

## Acceptance criteria

- [ ] Each file passes alone and in any order.
- [ ] All 137 tests are still there. No test is weaker, skipped or without its checks.
- [ ] The run in the CI does not take longer than before. The ticket has both times.
- [ ] `docs/DEVELOPING.md` and `CONTRIBUTING.md` explain how to run one subject.
