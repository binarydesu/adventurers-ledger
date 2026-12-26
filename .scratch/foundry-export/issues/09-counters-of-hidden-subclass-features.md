# Counters of the first features of a subclass have no item in the export (S)

**Status:** done

**Category:** bug

**Blocked by:** None

**Value:** The counters of a subclass go to Foundry and back.

**Problem:** The first feature of a subclass is `hiddenInList`, so the export has no item for it. Its counter has no
place in the file. An import starts with nothing spent.

**Reproduce:** Export a paladin of the 2014 rules with a spent use of Channel Divinity, or a Bladesinger with a spent
Bladesong. Import the file.

Result: The file has no uses for it, and the counter is full after the import.

**Data:** In 500 random characters, 135 of 1352 counters have no item. Most of them are of this kind. Checked with a
local 5etools copy, version 2.42.0.

**Build:** Give such a counter an item. For example, export the hidden feature when it has a counter, or put the
counter at the item of the subclass if Foundry reads uses there.

**Accept when:**

- The counter of a hidden feature is at one item of the file, and an import gives the spent uses back.
- A hidden feature without a counter gives no new item.
- No counter is in the file twice.
- `docs/FOUNDRY.md` has the rule, also under "Not mapped".

**Start:** The loop over the features in `exportFoundryActor`, `shared/foundry.js`, and `placeCounters` in
`shared/foundry-uses.js`.

## Comments

2026-12-25:

- This finding comes from the work on the tickets of `.scratch/foundry-export/`.
- Another example: "Telekinetic Movement" of the Psi Warrior.

2026-12-26:

- The export gives the hidden feature an item when it has a counter. Foundry reads no uses at an item of the type `subclass` (`module/data/item/subclass.mjs` has no such field).
- The hidden features come after all other items, so a counter goes to one of them only when nothing else fits. The import uses the same rule and needed no change.
- 500 random characters with real data: before, 1354 of 1515 counters had an item. Now all but 2 have one, and each of them comes back. The 2 are free spells of a species that the character also casts with slots.
