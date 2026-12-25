# An item bonus to ability checks does not count for initiative (S)

**Status:** done

**Category:** bug

**Blocked by:** None. Proposed for after release 0.4.0.

**Value:** The initiative on the sheet is correct with a lucky item.

**Problem:** Initiative is a Dexterity check. The code adds an active effect on checks, but not `bonusAbilityCheck` of
an item. Skills get this bonus.

**Reproduce:** Dexterity 14 and an active item with `bonusAbilityCheck: "+1"`.

Result: Acrobatics is +3 and initiative is +2. Correct is +3 for both.

**Build:** Add `itemCheckBonus` to the initiative.

**Accept when:**

- The example gives +3 for both.
- An item that is not active adds nothing.

**Open points:**

1. A custom modifier for "check" does not count for initiative either, only an active effect does. Is this on purpose?
   Proposal: leave it, because there is a custom modifier for initiative.

**Start:** `computeSheet` (shared/engine/evaluate.js, line 1665). The line numbers are for commit `a77d2c8`.

## Comments

2026-12-25:

- This ticket comes from a review of all of `shared/engine/evaluate.js`.
- The probe used synthetic data and is not in the repository. Nobody checked this with real data yet.
- Done with the proposal of open point 1: a custom modifier for "check" does not count for initiative.
