# The Foundry export loses a feature that two classes have (M)

**Status:** done

**Category:** bug

**Blocked by:** None

**Value:** A character with two classes has the features of both in Foundry VTT.

**Problem:** `shared/foundry.js:256` finds a double feature by its type, name and source, without the class. A 2024
character with Cleric 5 and Paladin 5 has a feature with the same name twice. The file has only one of them. The text
and the used uses of the other one are gone after an import, without a note.

**Build:**

- Put the class into the key.
- Put a counter to the feature of its own class (`placeCounters`).

**Accept when:**

- A test with these two classes finds both features and both counters after an import.
- A character file of an older version still loads.

## Comments

2026-12-28: Done. The counters of the sheet know their class now, and the item in the file has it in its flag.
