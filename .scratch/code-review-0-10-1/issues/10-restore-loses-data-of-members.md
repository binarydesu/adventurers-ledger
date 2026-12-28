# A restore loses data of members that are not in the file (S)

**Status:** done

**Category:** bug

**Blocked by:** None

**Value:** A restore of an older backup does not change other parties without a word.

**Problem:** `server/backup.js:354`: a level that the DM released for a member who is not in the file is lost. A
character that moved to a newer party after the backup is a member of both parties after the restore.

**Build:**

- Keep the entry of a member who stays in the party.
- A character is in one party only. The preview says which party that is.

**Accept when:**

- A test for each of the two cases.

## Comments

2026-12-28: Done. A character that is in a party of the server that is not in the file stays in this party, and the
preview names both.
