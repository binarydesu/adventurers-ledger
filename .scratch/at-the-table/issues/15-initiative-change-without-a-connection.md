# A change of the initiative without a connection gets lost (M)

**Status:** ready-for-agent

**Category:** bug

**Blocked by:** None

**Value:** The DM does not lose hit points or turns when the connection breaks for a moment.

**Problem:** Without a connection, a change of the initiative stays on the page of the DM, and the app tries again.
When the DM leaves the page before the connection is back, the change is lost without a message.

**Build:** Before the DM leaves the page with a change that is not on the server, the app asks. When the DM comes back
to the page in the same tab, the change is still there and goes to the server.

**Accept when:**

- The app asks before the DM leaves the page with an open change.
- A change that is newer on the server is not overwritten without a message.
- Without an open change, nothing asks.

**Start:** `InitSync` for the page `client/src/pages/Initiative.jsx`, `holdPage` in `client/src/lib/router.js`.

## Comments

2026-12-26:

- This finding comes from the work on the NPCs and on the tools for the table.
