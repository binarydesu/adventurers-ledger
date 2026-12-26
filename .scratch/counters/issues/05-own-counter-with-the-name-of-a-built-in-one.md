# A counter can appear twice under the same name (S)

**Status:** ready-for-agent

**Category:** bug

**Blocked by:** None

**Value:** The player has one counter for one resource.

**Problem:** The app has a built-in counter for the dice of a psionic feature. When the data also gives a counter with
this name, the sheet can show both.

**Build:** The app shows one of them. Uses that are spent stay when the character opens the next time.

**Accept when:**

- The sheet has one counter for this feature, in both rules versions.
- A run over the real data finds no other pair with the same name and the same origin.

**Start:** `shared/engine/curated.js`, `shared/engine/counters.js`.

## Comments

2026-12-26:

- This finding comes from the work on the NPCs and on the tools for the table.
