# The two-handed damage ignores the martial arts die (S)

**Status:** done

**Category:** bug

**Blocked by:** None. Proposed for after release 0.4.0.

**Value:** A monk sees the correct damage for a weapon in two hands.

**Problem:** `computeAttacks` takes the martial arts die for the normal damage when it is better. The versatile damage
always uses the die of the weapon.

**Reproduce:** A monk with a martial arts die of 1d10 and a quarterstaff.

Result: 1d10 in one hand and 1d8 in two hands.

**Build:** Take the better die for the versatile damage too.

**Accept when:**

- The example gives 1d10 for both.
- A versatile die that is better than the martial arts die stays.
- A weapon that is no monk weapon works as before.

**Start:** `computeAttacks` (shared/engine/evaluate.js, line 2117). The line numbers are for commit `a77d2c8`.

## Comments

2026-12-25:

- This ticket comes from a review of all of `shared/engine/evaluate.js`.
- The probe used synthetic data and is not in the repository. Nobody checked this with real data yet.
- Done: the two-handed damage takes the martial arts die when it is better. The compare is the same as for one hand.
