# Two tests of the trash failed once under load (S)

**Status:** done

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

2026-12-27:

- The order of the trash is not the reason. Each of the two tests has only one item in its list.
- The reason: the test of the deleted party searched the trash for the roll "1d20". A random id of 32 hex digits can have
  these four characters, here "...a71d20". The test then stopped before it deleted the character of its player, so the
  test with two clicks counted 2 characters and not 1. The load only made more runs.
- It failed once in 80 runs with other work at the same time. The test now searches for the roll with its quotes, which no
  id can have. After the change, 200 runs passed, 50 of them in a row, with other work at the same time.
- The app has no error here.
