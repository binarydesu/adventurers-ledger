# A resistance that depends on an earlier choice is missing (M)

**Status:** needs-triage

**Category:** enhancement

**Blocked by:** None

**Value:** The sheet shows the resistance that belongs to the choice of the player.

**Problem:** Some features give a resistance that depends on a choice of another feature, for example on the kind of a
dragon or of a land. The sheet does not show it.

**Open points:** The text has no fixed form for this, so each feature needs a rule in `curated.js`. Some of the
choices are not Decisions in the app. Is the value worth the work? Proposal: only features whose choice is a Decision
already. A player can add the others by hand.

**Build:** Decide first.

**Accept when:**

- The features that the owner selects show the resistance that belongs to the Answer.
- Without an Answer, the sheet shows nothing.

**Start:** `applyFixedValues` in `shared/engine/evaluate.js`, and `shared/engine/curated.js`.

## Comments

2026-12-25:

- This finding comes from the work on ticket 02. That ticket leaves out these values on purpose.
