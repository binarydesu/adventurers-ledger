# The 2024 fighter cannot replace a rune (S)

**Status:** done

**Category:** bug

**Blocked by:** None

**Value:** The level-up offers each replacement that a rule allows.

**Problem:** The table `LEVEL_SWAPS` in `shared/engine/curated.js:89` has no `RN` for the fighter of the 2024 rules.
This fighter can take the older subclass with runes. The step from level 6 to 7 then offers no replacement. The 2014
fighter gets it.

**Build:**

- Add `RN` to the 2024 fighter.
- Compare the two tables for other gaps of this kind.

**Accept when:**

- A test with real data covers this subclass in both rules.

## Comments

2026-12-28: Done. The comparison also showed the infusions of an older artificer and the monk with spells in a book of
the 2024 rules.
