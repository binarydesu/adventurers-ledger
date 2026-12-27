# A change of the initiative without a connection gets lost (M)

**Status:** done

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

2026-12-27:

- Decision: With a connection, a click on a link waits until the last change is on the server, for at most 1.5 seconds.
  Then the page opens without a question. The app asks only when the server does not answer.
- Decision: The open change is in the session storage of the browser tab, for one user and one party. It also stays over
  a reload. The app checks each field when it reads the change back, and a damaged one does not count.
- Decision: When a value changed here without a connection and also on the server, nothing goes to the server until the
  DM chooses "Keep my changes" or "Discard my changes". The message names the figures, the turn or the order. A value of
  a sidekick that comes from its card does not count, because the list cannot overwrite it.
- A new field of a figure in the initiative needs an entry in `client/src/lib/init-draft.js`. Without it, an open change
  of this field does not come back.
