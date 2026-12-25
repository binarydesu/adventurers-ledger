# A class without spell slots lowers the slots of a multiclass character (S)

**Status:** done

**Category:** bug

**Blocked by:** None. Proposed for before release 0.4.0.

**Value:** A player does not lose spell slots at a level-up.

**Problem:** `computeSpellcasting` puts each class with a `casterProgression` into `casters`. A class that has no
spellcasting yet counts too. With two entries, the code uses the multiclass table and rounds the level of the other
class down. The multiclass table is only for two or more classes that have spellcasting.

**Reproduce:** Evaluate a 2014 character with paladin 5 and ranger 1. In both classes, spell slots start at level 2.

Result: 3 slots of level 1. Correct is 4 slots of level 1 and 2 slots of level 2, as for paladin 5 alone.

**Build:** Count only classes that have spell slots at their level. One such class uses its own table.

**Accept when:**

- Paladin 5 and ranger 1 (2014) have the slots of paladin 5.
- Paladin 5 and ranger 2 (2014) use the multiclass table with level 3.
- A subclass that casts, with a second class that has no slots yet, uses its own table.
- A caster class without a table of slots in the data works as before.

**Start:** `computeSpellcasting` (shared/engine/evaluate.js, line 1981) and `slotLevelOf`. The line numbers are for
commit `a77d2c8`.

## Comments

2026-12-25:

- This ticket comes from a review of all of `shared/engine/evaluate.js`.
- The probe used synthetic data and is not in the repository. Nobody checked this with real data yet.
- Done: Only classes with spell slots at their level count for the multiclass table. One such class uses its own table.
- The tests are in `test/unit/multiclass-slots.test.js`. The test with real data did not run, because no data was available.
