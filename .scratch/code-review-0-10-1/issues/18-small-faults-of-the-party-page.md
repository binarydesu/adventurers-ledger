# Small faults of the party page (S)

**Status:** done

**Category:** bug

**Blocked by:** None

**Value:** The party page tells the truth about each step.

**Problem:**

- "Leave" and "Delete" open the list of the parties also when the request failed (`client/src/pages/Party.jsx:303`,
  `:424`).
- Not proved yet: when the join works and the next request fails, the user sees an error (`PartyAssign.jsx:30`,
  `Party.jsx:113`).
- Not proved yet: an event between the first load and the first connection gets lost (`Party.jsx:266`,
  `Initiative.jsx:480`). `useClocks` loads again on `connected`.

**Build:**

- Go to the list only after a good answer.
- Check the two other cases with a test first, and then repair them.

**Accept when:**

- A test for each of the three cases.

## Comments

2026-12-28: Party, initiative and notes load again with each live connection, also with the first one.
