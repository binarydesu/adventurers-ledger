# More than four requests to the source at the same time (S)

**Status:** done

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

## Comments

2026-12-28: Done. The server has one queue for the data and the pictures. The build process borrows its places from
it. Pictures of homebrew come from other hosts and have a queue of their own.
