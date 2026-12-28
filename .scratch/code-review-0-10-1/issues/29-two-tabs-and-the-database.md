# Two tabs and the database of the browser (S)

**Status:** done

**Category:** bug

**Blocked by:** None

**Value:** A second tab does not disturb the first one.

**Problem:** Both points come from reading the code. They are not proved yet.

- `hosted-source.js:184`: one tab deletes a homebrew file, and the other tab still offers it at the table. One missing
  file then stops all files (`tables.js:207`).
- `db.js:31`: when the browser closes the database, each step fails until a reload.

**Build:**

- Prove both with a test first.
- Check which files are there before the app offers them, and leave out a missing one.
- Open the database again after the browser closed it.

**Accept when:**

- A test with two tabs for each case.

## Comments

2026-12-28: Both faults were real, and the tests prove it. The app opens the database again when a step finds it
closed.
