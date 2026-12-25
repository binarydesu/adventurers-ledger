# Items that set a speed change nothing (S)

**Status:** done

**Category:** bug

**Blocked by:** None. Proposed for after release 0.4.0.

**Value:** The sheet shows the flying speed or the higher walking speed that an item gives.

**Problem:** `computeSpeed` reads only `modifySpeed.bonus`, and of it only `*` and `walk`. It ignores `static`,
`equal`, `multiply` and a bonus for another kind of speed.

**Reproduce:** Equip an item with `modifySpeed: {equal: {fly: "walk"}}`, and then one with `modifySpeed: {static:
{walk: 40}}`.

Result: The speed stays 30 feet on foot, without flying.

**Build:** Read the four forms. A fixed speed never lowers a higher one.

**Accept when:**

- Each form changes the speed of an active item.
- Exhaustion and a condition with speed 0 count after the items.
- A form that the engine does not know changes nothing.

**Open points:**

1. Does `multiply` count all the time? Such an item often works only after an action. Proposal: leave `multiply` out,
   because the player can use an active effect.

**Start:** `computeSpeed` (shared/engine/evaluate.js, line 1852). The line numbers are for commit `a77d2c8`.

## Comments

2026-12-25:

- This ticket comes from a review of all of `shared/engine/evaluate.js`.
- The probe used synthetic data and is not in the repository. Nobody checked this with real data yet.
- Done with the proposal of open point 1: `multiply` changes nothing. `equal` knows only "as fast as walking".
- A fixed walking speed counts after the bonuses of features and items, and before own modifiers and effects.
