# Details of a stat block that are wrong or missing (S)

**Status:** ready-for-agent

**Category:** bug

**Blocked by:** None

**Value:** The DM reads the same values as in the book.

**Problem:** The finder of attacks gets no range from "ranged 150/600 ft.". The line of resistances can have a comma
at a wrong place before a note. A table in a stat block loses the roll of its first cells. The tag for the own spell
save DC shows nothing.

**Build:** Correct the four places.

**Accept when:**

- Each place has a unit test with synthetic data.
- A run over the real data shows no entry that gets worse.

**Start:** `monsterAttacks` in `shared/engine/companions.js`, `damageText` and `cleanEntries` in
`shared/monster-stat.js`, `stripTags` in `shared/util.js`.

## Comments

2026-12-26:

- This finding comes from the work on the NPCs and on the tools for the table.
