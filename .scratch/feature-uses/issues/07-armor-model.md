# The player cannot store the model of the arcane armor (M)

**Status:** needs-triage

**Category:** enhancement

**Blocked by:** None

**Value:** The sheet of an armorer has the values of the armor model in use.

**Problem:** The player picks a model at the table and can change it at a rest. The app has no place for this pick.
The speed and the uses of a model are never on the sheet.

**Data:** The armorer of `TCE` and `EFA`. Checked with a local 5etools copy, version 2.42.0.

**Build:** A pick on the sheet that can change at a rest. Other features could use it too, for example the
constellations of the stars druid. Decide first how it fits to the Decisions, which are part of the build.

**Accept when:**

- The sheet has the speed and the counters of the picked model, and of no other one.
- A change of the model removes the values of the old one.
- A character without a pick stays as it is now.

**Start:** `stateOf` and `processSubclass` in `shared/engine/evaluate.js`, `GLOSSARY.md` for the name of such a pick.

## Comments

2026-12-25:

- This finding comes from the work on `.scratch/evaluate-audit/issues/22-features-behind-two-references.md`.
- The maintainer decides about the design first.
