# The player cannot store the model of the arcane armor (M)

**Status:** ready-for-agent

**Category:** enhancement

**Blocked by:** None

**Value:** The sheet of an armorer has the values of the armor model in use.

**Problem:** The player picks a model at the table and can change it at a rest. The app has no place for this pick.
The speed and the uses of a model are never on the sheet.

**Data:** The armorer of `TCE` and `EFA`. Checked with a local 5etools copy, version 2.42.0.

**Build:** The feature on the sheet has a choice between its models. The pick is a **Mode** (see `GLOSSARY.md`): it is a
part of the play state and not of the build, so it is no Decision and never open. The engine reads the options from the
data and applies only what the picked one gives. After a rest that allows a change, the dialog of the rest names the
choice.

**Accept when:**

- The sheet has the speed and the counters of the picked model, and of no other one.
- A change of the model removes the values of the old one.
- A character without a pick stays as it is now.
- The player can change the model at any time. The app does not check when the last rest was.
- The pick stays after a reload, a level-up, a backup and the way to a party. A stored pick that the data does not have
  any more does nothing and does not stop the sheet.
- Somebody who only reads the sheet sees the pick and cannot change it.
- The spent uses of a model stay when the player changes the model and comes back before a rest.
- The way to give a feature a Mode is one entry in a table, so that other features can follow.

**Start:** `stateOf` and `processSubclass` in `shared/engine/evaluate.js`, `GLOSSARY.md` for the name of such a pick.

## Comments

2026-12-25:

- This finding comes from the work on `.scratch/evaluate-audit/issues/22-features-behind-two-references.md`.
- The maintainer decides about the design first.

2026-12-26, decision of the owner:

- The pick is on the sheet, beside the feature, as a part of the play state. This ticket builds it for the armorer only.
