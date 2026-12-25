# A subclass feat before the choice of the subclass is lost (S)

**Status:** done

**Category:** bug

**Blocked by:** None

**Value:** A homebrew subclass gives all feats that it promises.

**Problem:** The engine reads `featProgression` of a subclass only at the levels from the choice of the subclass on,
and only the difference to the level before. A feat of an earlier level never comes.

**Reproduce:** Give a subclass of the fixtures `featProgression: [{name: "Gift", category: ["G"], progression: {1:
1}}]`. Evaluate a character of level 3 with it.

Result: There is no Choice for the feat. With `progression: {3: 1}` it is there.

**Data:** No official subclass has this case (5etools 2.42.0). Only homebrew can have this fault.

**Build:** At the level of the choice, give also the feats of the earlier levels.

**Accept when:**

- A subclass with a feat at level 1 gives the Choice at the level where the player takes the subclass.
- A subclass with a feat at a later level works as before, with the same ids.
- Two feats at two early levels give two Choices with different ids.

**Start:** The call of `chooseProgressionFeats` with `:sub` in `shared/engine/evaluate.js`. Ticket 16 has the same
rule for features.

## Comments

2026-12-25:

- This finding comes from the work on ticket 16.
- Fixed. The feats of the earlier levels come last at the level of the choice, so the ids of the others stay the same.
