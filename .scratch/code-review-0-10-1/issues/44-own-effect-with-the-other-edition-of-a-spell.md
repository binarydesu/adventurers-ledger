# An effect does not end with the concentration (S)

**Status:** done

**Category:** bug

**Blocked by:** None

**Value:** The effect of an own spell ends together with the concentration.

**Problem:** `shared/engine/spell-effects.js:81` compares the spell with its source. A character concentrates on the
2014 version of a spell, and "+ Effect" offers only the 2024 version. The effect does not count as the own one and
stays on. The other way round has the same fault. `actions-box/02` says that such an effect counts as the own one.

**Build:**

- Compare the name of the spell in `putSpellEffect` and in `cleanSpellEffects`.

**Accept when:**

- A unit test for both directions. The effect ends with the concentration.

## Comments

2026-12-28: Done. The names of the spells count.
