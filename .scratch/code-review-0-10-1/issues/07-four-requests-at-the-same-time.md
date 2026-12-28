# More than four requests to the source at the same time (S)

**Status:** ready-for-agent

**Category:** bug

**Blocked by:** None

**Value:** The Ledger does not put more load on a site than the documents say.

**Problem:** `docs/server/README.md:136` says: "It sends at most four requests at the same time". The first load had
30 to 33 data requests at the same time, and 40 for pictures. `server/data/loader.js` limits only each index, and
`server/images.js:52` has no common limit.

**Build:**

- One queue for all requests to the source, for data and pictures.

**Accept when:**

- A test counts the open requests of a first load and of 40 pictures. There are never more than four.
