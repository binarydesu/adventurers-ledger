# The Psi Warrior of the 2024 rules has no counter for the Psionic Energy Dice (S)

**Status:** done

**Category:** bug

**Blocked by:** None

**Value:** The player counts the dice on the sheet.

**Problem:** The number of dice stands in a table in the text of "Psionic Power". No source of the counters reads it.

**Reproduce:** Build a fighter of level 3 with the subclass Psi Warrior (2024 rules).

Result: The counters are only Second Wind, Action Surge and Telekinetic Movement.

**Data:** Yes. Checked with a local 5etools copy, version 2.42.0.

**Build:** Give the counter: the number of dice for the level, one back on a short rest, all back on a long rest.
Check the Soulknife of the 2024 rules too.

**Accept when:**

- The Psi Warrior and the Soulknife of the 2024 rules have the counter with the correct number at each level.
- The subclasses of the 2014 rules keep their counters and ids.
- The sheet names the size of the die, if other counters of this kind do it.

**Start:** `RESOURCE_COLUMNS` and `FEATURE_RESOURCES` in `shared/engine/curated.js`, `buildCounters` in
`shared/engine/counters.js`.

## Comments

2026-12-25:

- This finding comes from the work on `.scratch/evaluate-audit/issues/22-features-behind-two-references.md`.

2026-12-26:

- The counter has the id `res:psionic-energy-dice:<class>`. The numbers are in `FEATURE_RESOURCES`, and a test with real data compares them with the table in the text at each level from 3 to 20.
- The sheet does not name the size of the die. The Superiority Dice do not have it either.
- The rule needs a character of the 2024 rules. It also counts there for the older print of both subclasses, which has the same numbers. With the 2014 rules, both subclasses stay as they were: they have no counter for these dice.
- A free use of the row itself stands beside the dice, for example at Telekinetic Movement. Each counter of such a row now has its name. Before, the free use looked like one more die.
