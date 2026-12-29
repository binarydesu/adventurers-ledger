# The planner of encounters misses its tables after an error (S)

**Status:** done

**Category:** bug

**Blocked by:** None

**Value:** "Try again" brings everything back.

**Problem:** When the party page opens without a connection, "Try again" loads the encounters and the monsters, but
not the tables of the game (`client/src/lib/game-tables.js:15`, `Encounters.jsx:239`). The XP and "Suggest" are
missing until the DM leaves the page. `at-the-table/21` asks for a button that works.

**Build:**

- `useGameTables` gets a way to try again, and the button uses it.

**Accept when:**

- A browser test opens the page without a connection and selects "Try again" with one. "Suggest" is there.

## Comments

2026-12-28: Done. All users of the tables share one request, so "Try again" also helps the loot generator and the
rating of an NPC.

2026-12-29: When only the tables fail, the encounters stay on the page. A message with "Try again" stands above them.
