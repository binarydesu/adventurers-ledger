# A homebrew class with an unknown spellcasting ability (S)

**Status:** ready-for-agent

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
