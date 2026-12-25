# A species trait from the list opens no Pool and no feat choice (S)

**Status:** done

**Category:** bug

**Blocked by:** None

**Value:** A species that the player builds from traits gives all that each trait promises.

**Problem:** `processSpeciesTraits` does not read `optionalfeatureProgression` and `featProgression` of a trait. A
class option and an option from the DM open both.

**Data:** Only homebrew has species with such a list of traits.

**Build:** Use `openFromOption` here too.

**Accept when:**

- A trait with one of the two fields opens its Pool or its feat choice, and a stored Answer counts.
- The ids of all other Pools stay the same.
- A trait that the player takes twice does not cause double ids.

**Start:** `processSpeciesTraits` and `openFromOption` in `shared/engine/evaluate.js`. Ticket 20 has the same case for
options from the DM.

## Comments

2026-12-25:

- This finding comes from reading the code. Reproduce it first.
- This finding comes from the work on ticket 20.
- Done: the fault occurred as described. A trait now uses the same code as an option of a class.
- A second pick that has its own text gives only what this text says, so it opens no second Pool.
