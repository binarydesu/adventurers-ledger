# The hosted edition starts without a connection (L)

**Status:** done

**Category:** enhancement

**Blocked by:** None

**Value:** A player opens the character in a place without internet.

**Problem:** The hosted edition has no service worker. When the page is open, a player can play on, but a reload
without a connection shows nothing. `docs/hosted/README.md` says so.

**Build:** A service worker keeps the files of the app and the pictures that the user saw. In this ticket, a user with
the rules data from a ZIP file can start without a connection, because this data is on the device already.

**Accept when:**

- After one visit with a connection, the app starts without one. The user opens, plays and changes the own characters.
- A new version of the app loads at the next start with a connection. The files of two versions never mix.
- The test page and the real page do not share files, and a new test page does not break the real page.
- The cache has at most 400 pictures. It has only pictures that the user saw, and no picture that needed a login.
- The party page says that the party needs a connection.
- With an address as the source, the app says without a connection that the rules data needs one, until ticket 02 is
  done.
- `docs/hosted/README.md` and `docs/hosted/SECURITY.md` say what the browser keeps and how to delete it.

**Notes:**

- The page of the project is in a folder of the host. The scope of the worker must be this folder, and the names of
  the caches need it too.
- A picture of another host gives an answer that the worker cannot read. Such an answer can count as several megabytes
  of storage. Measure this first.

**Start:** `client/public/sw.js` (server edition), `client/src/main.jsx`, the build of the hosted edition in
`scripts/` and `client/`, `docs/hosted/`.

## Comments

2026-12-26:

- The idea comes from a comparison with COMP/CON, the companion app of the game Lancer. Its code has the GPL and this
  repository has the MIT license. Take ideas only, and copy no code, text or picture.
- The owner decided the open points.
- Measured in Chromium with a picture of 100 KB: an answer that the worker can read counts as 100 KB. One that it cannot read counts as 6.75 MB on average. So the worker loads pictures with CORS and keeps only those. Pictures of a host without CORS show only with a connection.
- A start with a connection takes the page from the web server first, not from the cache. So a new version shows at the first start, and a fault in the worker cannot keep an old one.
- Without an answer after 4 seconds, the kept version starts.
- When the worker has a newer version than the one that the user saw last, a start without a connection has the older one. The rules data and the database in the browser belong to it.
- When the web server has no `sw.js` any more, the worker removes itself.
- The worker of a new version waits until no page is open. It does not use `skipWaiting`: Chrome then sometimes stops the old worker in the middle of a start, and the page stays empty. Nobody waits for a new version because of this, because each start with a connection takes the page from the web server.
