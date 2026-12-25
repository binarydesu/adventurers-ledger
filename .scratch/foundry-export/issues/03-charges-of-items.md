# The Foundry export has no charges of items (S)

**Status:** done

**Category:** enhancement

**Blocked by:** None

**Value:** A wand has its charges after the import into Foundry, and back.

**Problem:** The sheet has a counter for each item with charges. The export writes `system.uses` only for features and
spells. The import does not read the charges of items.

**Reproduce:** Export a character with a Wand of Magic Missiles.

Result: The sheet has a counter of 7. The item in the file has no `system.uses`.

**Data:** Checked with a local 5etools copy, version 2.42.0.

**Build:** Write maximum, spent charges and recovery to `system.uses` of the item. Read the spent charges back.

**Accept when:**

- A wand with 7 charges and 2 spent ones has them in the file.
- The recovery at dawn, dusk or midnight has the correct period, with a fixed number or a formula.
- An export and an import give the same spent charges, also for two items of the same name.
- An item without charges looks the same as before.
- `docs/FOUNDRY.md` describes it.

**Start:** `shared/foundry-uses.js`, the inventory part of `shared/foundry.js`, and `shared/foundry-import.js`.

## Comments

2026-12-25:

- Ticket 02 leaves out these charges on purpose. Its test in a running Foundry is open. Do this ticket after that
  test, or test both together.
- The items have `system.uses`, and the import reads the spent charges for each entry. Foundry has no uses for the type
  `loot`, so an item with charges is now `equipment`. The steps for the running Foundry are in ticket 02.
