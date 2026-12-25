# Natural armor does not count when the character wears armor (S)

**Status:** done

**Category:** bug

**Blocked by:** None. Proposed for after release 0.4.0.

**Value:** The player sees the better armor class.

**Problem:** `computeAc` looks at natural armor only when no armor is worn. The text of some species lets the player
use the natural armor when the worn armor gives less.

**Reproduce:** A species with natural armor 13 plus Dexterity, Dexterity 14, and worn leather armor.

Result: Armor class 13. Without the leather armor, it is 15.

**Build:** Keep natural armor as a candidate beside worn armor, but only when the text of the trait allows it.

**Accept when:**

- The example gives 15 when the text allows it.
- A trait whose text does not allow it works as before.
- A shield counts once for each candidate.
- An effect that needs armor does not raise the natural armor.

**Start:** `computeAc` (shared/engine/evaluate.js, line 1818), `parseNaturalArmor` and `NATURAL_ARMOR_TRAITS` in
`shared/engine/curated.js`. The line numbers are for commit `a77d2c8`.

## Comments

2026-12-25:

- This ticket comes from a review of all of `shared/engine/evaluate.js`.
- The probe used synthetic data and is not in the repository. Nobody checked this with real data yet.
- Done: natural armor counts beside worn armor when its text has one fixed sentence. All other texts work as before.
- The Defense fighting style and the magic bonus of the worn armor do not raise the natural armor.
