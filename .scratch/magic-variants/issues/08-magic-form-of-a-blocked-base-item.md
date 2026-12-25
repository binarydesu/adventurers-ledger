# The treasure tables can name the magic form of a blocked base item (S)

**Status:** ready-for-agent

**Category:** bug

**Blocked by:** None

**Value:** The treasure tables name no item that the admin blocked.

**Problem:** The tables of the books name finished items, such as "+1 Longsword". The build looks only for blocked
items of this name and for blocked variants. A block of the longsword alone probably leaves the text in the table.

**Build:** A finished item also counts as blocked when its only base item is blocked.

**Accept when:**

- With a blocked longsword, no table and no generated treasure names "+1 Longsword".
- Other magic weapons stay in the tables.

**Start:** `formsOfBlockedVariants` in `server/data/compendium.js`, and `buildGameTables` in
`server/data/game-tables.js`.

## Comments

2026-12-25:

- This finding comes from the work on the tickets of `.scratch/magic-variants/`.
- This finding comes from reading the code. Reproduce it first.
