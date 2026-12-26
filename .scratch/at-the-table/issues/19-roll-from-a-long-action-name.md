# A roll from an action with a long name can fail (S)

**Status:** ready-for-agent

**Category:** bug

**Blocked by:** None

**Value:** Each roll of a stat block works.

**Problem:** The name of an action can have 120 characters. The server takes a label of a roll only up to 80
characters. A roll from an action with a longer name then gets an error. This comes from reading the code. Nobody
tried it yet.

**Build:** The page cuts the label before it sends the roll, for all rolls at one place.

**Accept when:**

- A roll from an action with a name of 120 characters is in the dice log, with a cut label.
- A test covers it.

**Start:** `roll` in `client/src/lib/app.jsx`, the route `/rolls` in `server/api.js`.

## Comments

2026-12-26:

- This finding comes from the work on the NPCs and on the tools for the table.
