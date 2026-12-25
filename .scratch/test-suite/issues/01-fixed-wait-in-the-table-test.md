# A test of the static table can fail on a busy machine (S)

**Status:** done

**Category:** bug

**Blocked by:** None

**Value:** A red test always means a fault in the app.

**Problem:** The test "a message with too many values, or too many characters, ends the line" waits 20 ms and then expects a
message. On a busy machine, the message comes later, and the test fails.

**Reproduce:** Run the unit tests while other programs use all cores. It failed in 1 of 2 runs, and in 0 of 6 runs alone.

**Build:** Wait for the message itself, as `until` in the same file does.

**Accept when:**

- The test has no fixed wait for something that must come.
- A wait for something that must not come can stay.
- The test still fails when the limit does not work.

**Start:** `test/unit/static-table-trust.test.js`, the line `await wait(20)`.

## Comments

2026-12-25:

- This finding comes from the work on `.scratch/evaluate-audit/issues/04-weapon-filter-with-two-properties.md`.
- With load on all cores, the old test failed in 20 of 42 runs, and the new one in 0 of 83.
- The last test of the file had the same fixed wait before the end of a line. It now waits for the end itself.
