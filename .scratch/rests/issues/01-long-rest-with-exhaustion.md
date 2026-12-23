# A long rest with exhaustion 4 gives half the hit points (S)

**Status:** done

**Category:** bug

**Blocked by:** None

**Value:** A character has all hit points after a long rest.

**Problem:** With the 2014 rules, exhaustion 4 halves the hit point maximum. A long rest lowers the exhaustion to 3,
so the maximum is whole again. `restState` sets the hit points to the maximum from before the rest. The character
then has half of the hit points. The preview shows the same wrong number.

This error is older than the rest dialog.

**Reproduce:** Use the synthetic fixtures. Build a 2014 Fighter 8 with exhaustion 4. Call `restState` with "long".

| Value | Before the rest | After the rest |
|---|---|---|
| Hit point maximum | 26 | 52 |
| Current hit points | not relevant | 26, correct is 52 |

**Build:** A long rest fills the hit points up to the maximum that applies after the rest.

**Accept when:**

- In the case above, the character has 52 hit points after the rest.
- The preview shows 52.
- A 2014 character with exhaustion 5 still gets the halved maximum, because exhaustion 4 stays.
- A 2024 character gets the same hit points as before.
- A unit test covers exhaustion 4 and 5.

**Open points:**

1. `restState` gets only the sheet from before the rest. How does it get the new maximum? One option: the engine
   gives the maximum without exhaustion as a separate value.

**Start:** `shared/engine/rest.js` (`restState`, line 70) and `shared/engine/evaluate.js` (line 1421 halves the
maximum). The line numbers are for commit `d05a089`.

## Comments

2026-12-23:

- This ticket comes from a code review of the commits after `9890d45` up to `d05a089`.
- The probe is not in the repository.
- Done. The sheet has the maximum without exhaustion as `hp.whole`.
