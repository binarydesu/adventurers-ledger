# "Save State to File" of the site leaves out the characters (S)

**Status:** done

**Category:** enhancement

**Blocked by:** None

**Value:** A user of the static edition does not trust a file that has no characters in it.

**Problem:** The menu "Settings" of a 5etools site has "Save State to File". Its text promises "any locally-stored
data". The file has only what the scripts of the site keep (`StorageUtil`). The characters are in the database
`adventurers-ledger`, so they are not in the file. Nothing on the page says so.

**Decision of the owner (2026-12-29):** "Save State to File" of the site also has the characters.

**What to do:**

- Keep a copy of the characters in `StorageUtil` of the site, below one key of the Ledger. The database
  `adventurers-ledger` stays the main store.
- "Load State from File" removes each key that the file does not have. Thus the copy is never the only one.
- When the copy has characters that the database does not have, or newer ones, the page "Roster" asks before it takes
  them. It uses the preview and the checks of the backup file, because the file can come from anybody.
- The pictures need space a second time. If the copy with pictures does not fit, keep the copy without them and say so.
- Parties, NPCs and the keys of the table stay out. The text on the page says this, and it names the backup file of the
  Ledger as the complete one.

**Accept when:**

- A test saves the state of the synthetic site, clears the browser, loads the file, and has the characters again after
  the question.
- A state file without the key of the Ledger changes no character.
- A changed or damaged copy does not stop the page and does not replace a character without a question.
- `docs/static/README.md`, `docs/STATIC.md` (points of contact) and `docs/static/SECURITY.md` name the copy.

## Comments

2026-12-29: The owner decided to integrate all of it. The copy also has the parties of the DM, the NPCs and the roll
tables, in the form of the backup file. Only the keys of the table and the characters of other players stay out. The
state file is thus as complete as "Save all to a file".
