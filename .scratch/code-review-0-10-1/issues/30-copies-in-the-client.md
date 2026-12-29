# Copies of the same code in the client (S)

**Status:** done

**Category:** enhancement

**Blocked by:** None

**Value:** A new field or a repair reaches all places.

**Problem:**

- `ledger.js:318` in `client/src/backend/static` has a second list of `PARTY_CONTENT`. The recipe in
  `docs/MAINTENANCE.md` does not name it. A new field of a party then gets lost when a file updates a party.
- Three ways to save a file: `lib/download.js:9`, `lib/backup.js:36`, `lib/pdf-download.js:13`. The first one removes
  the address at once, the others after 10 seconds.
- `lib/clocks.js:15` and `lib/sidekicks.js:12` have the same code for the load and a new connection.

**Build:**

- Make the list from `PARTY_CONTENT`.
- One function for the download and one hook for the load.

**Accept when:**

- A test adds a field to `PARTY_CONTENT` and finds it after an update from a file.

## Comments

2026-12-28: The download, the list of a party and the fields of a party have one place each. A test needs a value for
each field of `PARTY_CONTENT`, so a new field without a value fails.
