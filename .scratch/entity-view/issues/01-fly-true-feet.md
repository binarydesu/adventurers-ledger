# The species view shows "fly true ft." (XS)

**Status:** ready-for-agent

**Category:** bug

**Blocked by:** None

**Value:** The player can read the speed of a species.

**Problem:** A speed in the data can be a number, `true` (as fast as walking) or an object with a number and a
condition. `speedText` writes each value as it is.

**Reproduce:** Call `speedText({walk: 30, fly: true})` and `speedText({walk: 30, fly: {number: 30, condition:
"..."}})`.

Result: "30 ft., fly true ft." and "30 ft., fly [object Object] ft.".

**Data:** 16 entries of the official data have a speed that is no number (5etools 2.42.0).

**Build:** Write the walking speed for `true`, and the number for an object. Leave out fields that are no speed, such
as `canHover`.

**Accept when:**

- The first example gives "30 ft., fly 30 ft.".
- The second example gives "30 ft., fly 30 ft.". The condition can follow.
- A speed with only numbers looks the same as before.

**Start:** `speedText` in `client/src/lib/format.js`, and its use in `client/src/components/EntityView.jsx`.

## Comments

2026-12-25:

- This finding comes from the work on `.scratch/evaluate-audit/issues/21-hover-counts-as-a-speed.md`.
