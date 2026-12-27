# The label of a condition is hard to read in the party list (S)

**Status:** done

**Category:** bug

**Blocked by:** None

**Value:** Each user can read the conditions of a character.

**Problem:** The label of a condition in the list of the party has a solid red background. The contrast of its text is
too low.

**Build:** The label gets colors with a contrast of at least 4.5 to 1, by day and by night.

**Accept when:**

- The measured contrast is at least 4.5 to 1 in both color schemes.

**Start:** `client/src/styles.css`, the list of members in `client/src/pages/Party.jsx`.

## Comments

2026-12-26:

- This finding comes from the work on the NPCs and on the tools for the table.

2026-12-27:

- Measured before the change: 3.96 to 1 by day and 8.24 to 1 by night. After it: 9.76 to 1 by day and 7.54 to 1 by
  night, at 320, 390 and 1280 px.
- Decision: The labels have the colors of the labels in the initiative, so one label has one look.
