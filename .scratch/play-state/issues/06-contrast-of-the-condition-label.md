# The label of a condition is hard to read in the party list (S)

**Status:** ready-for-agent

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
