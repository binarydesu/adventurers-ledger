# A species that hovers shows "canHover" as a speed (S)

**Status:** done

**Category:** bug

**Blocked by:** None

**Value:** The sheet shows only real speeds.

**Problem:** The engine reads each field of `speed` as a kind of speed. The field `canHover` has the value `true`, so it becomes
the walking speed.

**Reproduce:** Evaluate a character of a species with `speed: {walk: 30, fly: 30, canHover: true}`.

Result: `sheet.speed` has `canHover: 30`.

**Data:** No official species has this field (5etools 2.42.0). Only homebrew can have this fault.

**Build:** Read only the known kinds of speed.

**Accept when:**

- The example has only walking and flying.
- A fixed speed and `true` (as fast as walking) work as before for each kind of speed.

**Start:** The part "speed" of the species code in `shared/engine/evaluate.js`, near `this.speed = {}`.

## Comments

2026-12-25:

- This finding comes from the work on ticket 06.
- Done: the engine reads only walking, burrowing, climbing, flying and swimming. Other fields of `speed` have no effect.
- The data check already removes `canHover` from loaded data. The fault did not occur in the app, only in the engine alone.
