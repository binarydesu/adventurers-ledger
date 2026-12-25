# Flash of Genius comes back too seldom at higher levels (S)

**Status:** done

**Category:** bug

**Blocked by:** None

**Value:** An artificer sees the correct number of uses after a short rest.

**Problem:** In the class `artificer|efa`, two later features change how the uses of Flash of Genius come back. The
counter has a rule in `curated.js`, and this rule always says "long". The reader of the text does not look at features
with a rule.

**Reproduce:** Evaluate `artificer|efa` at level 14.

Result: The counter has the recharge "long", the same as at level 7.

**Build:** Let the recharge of the rule depend on the class level, as other rules do. Read the text of the features of
level 14 and 20 for the correct values.

**Accept when:**

- From level 14 on, a short rest gives back what the text says.
- Level 20 has the value of its text too, if a counter can show it.
- `artificer|tce` stays as it is.
- The id of the counter stays the same.

**Start:** `FEATURE_RESOURCES` in `shared/engine/curated.js`. `recharge` can be a function of the level.

## Comments

2026-12-25:

- Checked with a local 5etools copy, version 2.42.0.
- This finding comes from the work on ticket 01.
- Fixed. From level 14 on, a short rest gives back one use. At level 20 it gives back all uses while the character is
  attuned to an item, as the text says.
