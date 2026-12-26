# Two tests of the trash failed once under load (S)

**Status:** ready-for-agent

**Category:** bug

**Blocked by:** None

**Value:** A red test always means an error in the code.

**Problem:** Two tests in `test/server/trash.test.js` failed once while the browser tests ran at the same time: the
one with two clicks on "Delete", and the one with a deleted party in the trash of its DM. More than 20 later runs
passed, also several at the same time.

**Build:** Find out if the order of two items with the same time of deletion is the reason. The list sorts only by
this time, and the tests read the first item.

**Accept when:**

- The order of the trash is fixed for two items with the same time, or another reason is found.
- The tests pass 50 times in a row, with other work at the same time.

**Start:** `server/trash.js`, `test/server/trash.test.js`.

## Comments

2026-12-26:

- This finding comes from the work on the NPCs and on the tools for the table.
