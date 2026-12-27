# A homebrew class with an unknown spellcasting ability (S)

**Status:** done

**Category:** bug

**Blocked by:** None

**Value:** A mistake in homebrew gives a message and no wrong number.

**Problem:** When a homebrew class names a spellcasting ability that does not exist, the modifier of its spells is not
a number that makes sense. No message tells the reason.

**Build:** The data check names the class. The sheet uses no modifier from an unknown ability.

**Accept when:**

- The data check shows the entry.
- The sheet has a valid spell save DC or none, and no error.

**Start:** `evaluate.js` and `data-check.js` in `shared/engine`.

## Comments

2026-12-26:

- This finding comes from the work on the NPCs and on the tools for the table.

2026-12-27:

- The data check writes an empty text for an unknown ability and reports it. A missing field stays as before: the class casts with Intelligence.
- A full name such as "Charisma" now counts as the ability.
- The sheet and the Spells tab leave out the save DC and the spell attack of such a class. The class keeps its spells and slots.
- The party and the Foundry export take the numbers of the next class that has them.
