# The old connection to the table stays open after an error (S)

**Status:** done

**Category:** bug

**Blocked by:** None

**Value:** A player gets each event of the table once.

**Problem:** `client/src/backend/static/tables.js:385`: when `#catchUp` fails after the greeting, the next try opens a
new connection, and the old one stays open. After two errors, one event for a rest came three times.

**Build:**

- Close the channel in the error case.

**Accept when:**

- A test in `test/table-pair.mjs` lets two requests fail. The event comes once.

## Comments

2026-12-28: Done. The first connection also closes when the greeting fails.
