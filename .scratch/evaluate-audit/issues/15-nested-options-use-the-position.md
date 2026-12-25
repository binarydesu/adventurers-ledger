# A removed option gives its Answer to the next one (S)

**Status:** done

**Category:** bug

**Blocked by:** None. Proposed for after release 0.4.0.

**Value:** A player keeps the correct Answers after a change of an option.

**Problem:** An optional feature can open a Pool of its own. Its id has the position of the feature in the list, not
its key. When the player removes the first feature, the second one moves up and gets the Answers of the first one.

**Reproduce:** Pick two optional features that each open a Pool "Sub". Answer the first with "One" and the second with
"Two". Then remove the first feature.

Result: The second feature now has "One".

**Build:** Build the id from the key of the optional feature.

**Accept when:**

- After the change, the second feature still has "Two".
- Two features from different Pools do not share an id.

**Open points:**

1. A new id loses the Answers of stored characters. Is a step that moves them to the new id necessary? First check
   with real data if any official entry has this form.

**Start:** `processOptionalFeatures` (shared/engine/evaluate.js, line 1338). The line numbers are for commit
`a77d2c8`.

## Comments

2026-12-25:

- This ticket comes from a review of all of `shared/engine/evaluate.js`.
- The probe used synthetic data and is not in the repository. Nobody checked this with real data yet.
- The owner decided: the engine does not move or read old Answers. The player answers again.
- The id now has the key of the feature. An Answer with the old id stays stored and has no effect.
