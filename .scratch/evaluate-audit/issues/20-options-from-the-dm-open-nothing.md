# An option from the DM opens no Pool and no feat choice (S)

**Status:** done

**Category:** bug

**Blocked by:** None

**Value:** An option from the part "From your DM" gives all that it promises.

**Problem:** `processExtras` gives an option its effects through `gainOption`. It does not read `optionalfeatureProgression` and
`featProgression` of the option. `processOptionalFeatures` reads both for a normal option.

**Reproduce:** Give an optional feature of the fixtures an `optionalfeatureProgression`. Evaluate a character that has this
feature in `pools["extra:options"]`.

Result: The result has no Pool for it. As an option of a class, the same feature opens the Pool.

**Data:** Two official optional features have such a field (5etools 2.42.0).

**Build:** Use the same code for both cases.

**Accept when:**

- An option from the DM opens its Pool and its feat choice, and a stored Answer counts.
- The ids of all other Pools stay the same.
- An option that comes twice does not cause double ids.

**Start:** `processExtras` and `processOptionalFeatures` in `shared/engine/evaluate.js`. `test/unit/extra-feats.test.js` has the same
case for feats.

## Comments

2026-12-25:

- This finding comes from the work on ticket 01, by reading the code. Reproduce it first.
- Done: the fault occurred as described. An option from the DM now uses the same code as an option of a class.
- The Pool has the same id in both cases, so an Answer stays when the option moves from the DM to a class.
