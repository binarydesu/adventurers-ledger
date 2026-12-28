# "Save State to File" of the site leaves out the characters (S)

**Status:** needs-triage

**Category:** enhancement

**Blocked by:** None

**Value:** A user of the static edition does not trust a file that has no characters in it.

**Problem:** The menu "Settings" of a 5etools site has "Save State to File". Its text promises "any locally-stored
data". The file has only what the scripts of the site keep (`StorageUtil`). The characters are in the database
`adventurers-ledger`, so they are not in the file. Nothing on the page says so.

**Decide:**

- A: Say it. The page "Roster" and `docs/static/README.md` name the file of the Ledger as the only backup. This is the
  recommendation.
- B: Also keep a copy of the characters in `StorageUtil`, so that the file of the site has them. "Load State from File"
  removes each key that the file does not have, so this can only be a copy and never the main store. The copy needs
  space for the pictures a second time, and the app must ask before it takes characters from it.

**Accept when (A):**

- The backup part of the page "Roster" says in the static edition that the file of the site has no characters.
- The README of the static edition says the same.
