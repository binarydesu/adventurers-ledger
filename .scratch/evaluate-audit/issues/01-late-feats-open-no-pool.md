# A feat from the DM opens no option Pool (S)

**Status:** done

**Category:** bug

**Blocked by:** None. Proposed for before release 0.4.0.

**Value:** A feat from the part "From your DM" gives all that it promises.

**Problem:** `run` builds the Pools of optional features in `processOptionalFeatures`. The feats of `processExtras`
come after this step. If such a feat has `optionalfeatureProgression`, `registerOptPool` stores the Pool, but no step
reads it any more. The same occurs for a feat that an optional feature gives.

**Reproduce:** With the fixtures, evaluate a 2024 fighter 1 with `pools: {"extra:feats": ["initiate|tst"]}`.

Result: The feat is on the sheet, but the result has no Pool "Test Invocations" and no Open decision.

**Build:** Process feats and option Pools until nothing new comes. Process each Pool only once, and keep a limit for
the number of rounds.

**Accept when:**

- The example has the Pool, it is an Open decision, and a stored Answer counts.
- A feat that an optional feature gives opens its Pool too.
- Two entries that open each other do not cause an endless loop.
- The ids of all other Pools stay the same.

**Start:** `run` (shared/engine/evaluate.js, line 1401), `processOptionalFeatures`, `processExtras` and
`processFeatQueue`. The line numbers are for commit `a77d2c8`.

## Comments

2026-12-25:

- This ticket comes from a review of all of `shared/engine/evaluate.js`.
- The probe used synthetic data and is not in the repository. Nobody checked this with real data yet.
- The engine now reads the Pools that late feats open. `test/unit/extra-feats.test.js` has the tests.
- A late Pool does not offer an option that the character has from another Pool.
