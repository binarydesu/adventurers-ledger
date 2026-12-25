# A weapon filter with two properties never fits (S)

**Status:** done

**Category:** bug

**Blocked by:** None. Proposed for before release 0.4.0.

**Value:** A character is proficient with all weapons that the class gives.

**Problem:** `applyProficiencies` stores the text of `property` in the filter as one value. `isProficientWeapon` then
looks for one property with the name "finesse;light". No weapon has it. `weaponFilterOptions` in the same file splits
the values at the semicolon. The same occurs for two weapon categories: only the first one of martial and simple
counts.

**Reproduce:** Evaluate a class with `weaponProficiencies: [{simple: true, all: {fromFilter: "type=martial
weapon|property=finesse;light"}}]` and a rapier.

Result: The rapier has no proficiency bonus.

**Data:** We do not know if the 5etools data has a filter of this form. Check this first. Without such a filter, the
fault is only in homebrew, and the ticket can wait until after the release.

**Build:** Use one function that reads a filter, for both places. One of the properties is enough.

**Accept when:**

- A martial weapon with one of the two properties is proficient. A martial weapon without them is not.
- A filter with one property works as before.
- A filter with two categories gives both.
- A test in `test/realdata` checks the 2024 rogue with a rapier and a shortsword, and the 2024 monk with a shortsword.

**Start:** `applyProficiencies` (shared/engine/evaluate.js, line 451), `weaponFilterOptions` and `isProficientWeapon`.
The line numbers are for commit `a77d2c8`.

## Comments

2026-12-25:

- This ticket comes from a review of all of `shared/engine/evaluate.js`.
- The probe used synthetic data and is not in the repository. Nobody checked this with real data yet.
- Done: one function reads the filter for both places. A filter without a known category or property gives no weapon.
- The test with real data is in `test/realdata/weapon-filters.test.js`. It has not run yet, so the question about the data stays open.
- The test with real data ran and passed with 5etools 2.42.0. The official data has such a filter, for the 2024 rogue.
