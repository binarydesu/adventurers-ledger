# Unarmored Defense of a second class counts too (S)

**Status:** done

**Category:** bug

**Blocked by:** None. Proposed for after release 0.4.0.

**Value:** The armor class of a multiclass character is correct.

**Problem:** A character that has "Unarmored Defense" cannot get it again from another class. `computeAc` uses the
formulas of both classes and takes the best one.

**Reproduce:** A 2014 character with monk 1 and then barbarian 1, Dexterity 14, Constitution 18, Wisdom 16.

Result: Armor class 16 from the barbarian. Correct is 15 from the monk.

**Build:** Use only the "Unarmored Defense" of the class that came first.

**Accept when:**

- The example gives 15. With the classes in the other order, it gives 16.
- Other formulas, such as natural armor, still count as candidates.

**Start:** `computeAc` (shared/engine/evaluate.js, line 1810) and `AC_FORMULAS` in `shared/engine/curated.js`. The
line numbers are for commit `a77d2c8`.

## Comments

2026-12-25:

- This ticket comes from a review of all of `shared/engine/evaluate.js`.
- The probe used synthetic data and is not in the repository. Nobody checked this with real data yet.
- Done: only the first "Unarmored Defense" that the character got counts. The class features stand in the order of the levels.
- A homebrew class with this feature can come first. Then the formula of the second class does not count.
