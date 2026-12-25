# The order of the inventory changes an ability score (S)

**Status:** done

**Category:** bug

**Blocked by:** None. Proposed for after release 0.4.0.

**Value:** The same items always give the same score.

**Problem:** `computeAbilities` applies the items one after the other. A fixed score and a bonus then give different
results. A bonus also has no maximum, but the text of such items often names one.

**Reproduce:** Strength 18, one item with `ability: {static: {str: 21}}` and one with `ability: {str: 2}`. Then change
their order. Also try Strength 20 with only the bonus.

Result: 23 or 21, by the order. With Strength 20 and the bonus, the score is 22.

**Build:** Apply all bonuses first, then the highest fixed score. Read the maximum of a bonus from the text of the
item, with a fixed sentence form.

**Accept when:**

- The example gives 21 in both orders.
- A bonus stops at the maximum that the text of the item names. It never lowers a score.
- A bonus without a maximum in the text works as before.

**Start:** `computeAbilities` (shared/engine/evaluate.js, line 1462). The line numbers are for commit `a77d2c8`.

## Comments

2026-12-25:

- This ticket comes from a review of all of `shared/engine/evaluate.js`.
- The probe used synthetic data and is not in the repository. Nobody checked this with real data yet.
- Done. The penalties of items count first, then the bonuses, then the highest fixed score.
- `abilityMaximum` in `shared/engine/text-grants.js` reads "Your Strength score increases by 2, to a maximum of 20".
