# Channel Divinity of two classes gives too many uses (2014) (S)

**Status:** done

**Category:** bug

**Blocked by:** `.scratch/counters/issues/01-build-the-list.md`

**Value:** A multiclass character has the correct number of uses.

**Problem:** In the 2014 rules, a second class with "Channel Divinity" gives its effects, but no more uses. The engine
makes one counter for each class.

**Reproduce:** A 2014 character with cleric 2 and paladin 3.

Result: Two counters with one use each. Correct is one use in total.

**Build:** In the 2014 rules, make one counter with the highest number of uses of the classes.

**Accept when:**

- The example has one counter with one use.
- Cleric 6 and paladin 3 have one counter with two uses.
- A character with one class keeps its counter id and its spent uses.
- The 2024 rules work as before.

**Start:** `FEATURE_RESOURCES` in `shared/engine/curated.js` (line 100) and `computeResources` in
`shared/engine/evaluate.js`. The line numbers are for commit `a77d2c8`.

## Comments

2026-12-25:

- This ticket comes from a review of all of `shared/engine/evaluate.js`.
- The probe used synthetic data and is not in the repository. Nobody checked this with real data yet.
- After the ticket above, the code is in `shared/engine/counters.js`.
- Done. The classes share one counter with the highest number of uses. The class that had the feature first keeps the id.
- 1000 random mixes with real data gave 163 differences. Each one is two counters that became one.
