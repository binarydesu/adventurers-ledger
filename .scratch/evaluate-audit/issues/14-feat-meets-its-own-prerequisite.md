# A feat meets its own prerequisite (S)

**Status:** done

**Category:** bug

**Blocked by:** None. Proposed for after release 0.4.0.

**Value:** The sheet warns about a feat that the character could not take.

**Problem:** `checkPrereqs` compares the prerequisite with the final scores. They include the increase of the feat
itself, items and later levels.

**Reproduce:** Strength 12 and a feat that needs Strength 13 and gives +1 Strength.

Result: No warning.

**Build:** Check the ability scores of the character before the feat: base scores and increases from before, without
items and without later levels.

**Accept when:**

- The example gives the warning.
- With Strength 13 before the feat, there is no warning.
- The random character and the sheet still use one check.

**Start:** `checkPrereqs` (shared/engine/evaluate.js, line 1491), `processFeatQueue` and `prereqMetBySheet`.
`shared/engine/randomize.js` also calls `prereqMetBySheet`. The line numbers are for commit `a77d2c8`.

## Comments

2026-12-25:

- This ticket comes from a review of all of `shared/engine/evaluate.js`.
- The probe used synthetic data and is not in the repository. Nobody checked this with real data yet.
- The sheet and the random character use the scores before the feat. A custom modifier and an increase without a known level count.
- A feat from the DM has no level, so the final scores still count there. Tests: `test/unit/feat-prerequisite.test.js`.
