# Subclass features at an unexpected level are lost without a message (S)

**Status:** needs-triage

**Category:** bug

**Blocked by:** None. Proposed for after release 0.4.0.

**Value:** A player with a homebrew subclass gets all features, or a note about the missing ones.

**Problem:** `processLevels` calls `processSubclass` only at a level where the class has `gainSubclassFeature`. If a
subclass has a feature at another level, the character does not get it. Nothing says so.

**Reproduce:** A class with `gainSubclassFeature` only at level 1, and a subclass with features at the levels 1 and 2.
Evaluate the class at level 2.

Result: Only the feature of level 1 is there, and there is no warning.

**Build:** Decide the open point first.

**Accept when:**

- The character has the feature, or the sheet names it as missing.
- A subclass with features only at the levels of the class works as before.

**Open points:**

1. Give the feature at its own level, or only show a warning? Proposal: give the feature when the character already
   has the subclass. A feature from a level before the choice of the subclass gives a warning.

**Start:** `processLevels` (shared/engine/evaluate.js, line 1082) and `processSubclass`. The line numbers are for
commit `a77d2c8`.

## Comments

2026-12-25:

- This ticket comes from a review of all of `shared/engine/evaluate.js`.
- The probe used synthetic data and is not in the repository. Nobody checked this with real data yet.
