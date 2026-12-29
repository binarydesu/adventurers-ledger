# Wrong hit points after a long rest with an own effect (S)

**Status:** done

**Category:** bug

**Blocked by:** None

**Value:** A long rest gives the correct hit points.

**Problem:** `shared/engine/rest.js:73` fills the hit points to the maximum before the rest. An own effect "until long
rest" is still in it. With -10 hit points, the character has 24 of 34 after the rest. With +10, it has 44 of 34.
`rests/01` asks for the maximum that applies after the rest.

**Build:**

- Calculate the maximum without the effects that end at the rest.

**Accept when:**

- Unit tests for an effect on the hit points and for one on Constitution, up and down.

## Comments

2026-12-28: Done. The rest computes the maximum again from the play state after it, so spell effects and exhaustion
count too. The same is true for a short rest.

2026-12-29: The final review found that a rest did not count the allowed sources and the variants of the party. It does
now.
