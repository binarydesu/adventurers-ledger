# "Not saved" stays after a short error (S)

**Status:** done

**Category:** bug

**Blocked by:** None

**Value:** The sign goes away when the server has everything.

**Problem:** `client/src/lib/save-queue.js:100`: when only the summary is due and the request fails for a short time,
the next try sends nothing. "Not saved" stays until the next change.

**Build:**

- Mark the summary as due again when the request fails.

**Accept when:**

- A unit test lets one such request fail. The next try sends the summary.

## Comments

2026-12-28: Done.
