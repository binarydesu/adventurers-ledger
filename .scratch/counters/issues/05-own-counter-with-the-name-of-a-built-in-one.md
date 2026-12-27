# A counter can appear twice under the same name (S)

**Status:** done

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

2026-12-27:

- A class table column with this name did not give a second counter, before this change too. The second counter came from the own counter of a player with the name "Psionic Energy Dice".
- The sheet now has one counter. The counter of the rules takes the id of the own counter, so the spent uses stay in the stored character (ADR 0003). The maximum and the recharge are those of the rules.
- With the 2014 rules, the rules have no counter for these dice, so the own counter stays as it is.
- When the player removes the own counter, the counter of the rules gets its own id again and starts full.
- Run over the real data: each class and subclass, both rules versions, at level 3 and 20. No build has two counters with one name, and no counter changed.
- Not changed: a fighter and rogue with both psionic subclasses has two counters "Psionic Energy Dice", one for each class.
