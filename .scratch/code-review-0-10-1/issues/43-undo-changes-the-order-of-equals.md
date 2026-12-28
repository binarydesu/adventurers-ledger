# "Undo" changes the order of two equal values (S)

**Status:** done

**Category:** bug

**Blocked by:** None

**Value:** "Undo" gives the list back as it was.

**Problem:** `undoStep` in `shared/initiative.js:371`: A and B have 6, C has 3. The DM sets A to 11 and selects
"Undo". The list is then B, A, C. `at-the-table/03` says: "A figure comes back to its old place in the list."

**Build:**

- Also bring the order back, when nobody changed it after the step.

**Accept when:**

- A unit test for this case, and one where the order changed after the step.

## Comments

2026-12-28: Done.
