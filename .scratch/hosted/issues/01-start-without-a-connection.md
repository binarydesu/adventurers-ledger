# The hosted edition starts without a connection (L)

**Status:** needs-triage

**Category:** enhancement

**Blocked by:** None

**Value:** A player opens the character in a place without internet.

**Problem:** The hosted edition has no service worker. When the page is open, a player can play on, but a reload without
a connection shows nothing. `docs/hosted/README.md` says so.

**Build:** A service worker keeps the files of the app. The rules data stays available for the source that the user
chose.

**Accept when:**

- After one visit with a connection, the app starts without one and opens a character with all its rules.
- A new version of the app loads at the next start with a connection. No old file stays with a new one.
- The test page and the real page do not share files.
- The party page says that there is no connection.

**Open points:**

1. How large is the rules data in the cache, and does Safari keep it? Measure this first.
2. What happens with a data address that needs a login? The login must not be in a cache.
3. Are the pictures available too? Recommendation: only those that the user saw.

**Start:** `client/public/sw.js` (server edition), `scripts/`, `client/src/backend/static/hosted-source.js`,
`docs/hosted/README.md`, `docs/hosted/SECURITY.md`.

## Comments

2026-12-26:

- The idea comes from a comparison with COMP/CON, the companion app of the game Lancer. Its code has the GPL and this
  repository has the MIT license. Take ideas only, and copy no code, text or picture.
