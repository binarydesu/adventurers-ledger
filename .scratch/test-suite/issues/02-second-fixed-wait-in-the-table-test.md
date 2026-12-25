# A second test of the static table has a fixed wait (XS)

**Status:** ready-for-agent

**Category:** bug

**Blocked by:** None

**Value:** A red test always means a fault in the app.

**Problem:** The test "a change of the table is not lost" waits 100 ms before its next step. It needs the message that
comes in this time. On a very busy machine, the message can come later.

**Build:** Wait for the effect of the message.

**Accept when:**

- The test has no fixed wait for something that must come.
- The test still fails when the app loses the change.

**Start:** `test/unit/static-table-trust.test.js`, the line `await wait(100)`.

## Comments

2026-12-25:

- The test did not fail in 15 runs on a busy machine.
- This finding comes from the work on ticket 01.
