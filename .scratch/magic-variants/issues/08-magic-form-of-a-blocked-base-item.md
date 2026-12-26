# The treasure tables can name the magic form of a blocked base item (S)

**Status:** done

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

2026-12-26:

- Reproduced with real data: with a blocked Chain Mail (PHB), the 2014 tables still named 14 magic forms of it, and with a blocked Shield (XPHB), the 2024 tables named the shields +1 to +3. The tables of the books name no "+1 Longsword". They only say "+1 Weapon", and the generator already took no blocked base item for it.
- The base items of the DMG count with the 2014 rules, those of the XDMG with the 2024 rules, as in the generator. A block of the 2024 shield alone leaves "+1 Shield" in the 2014 tables.
- A blocked source blocks its base items too. A name without a source is an item of the book that has the table.
