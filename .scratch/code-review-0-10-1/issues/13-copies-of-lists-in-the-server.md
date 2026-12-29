# Copies of the same check in the server (S)

**Status:** done

**Category:** enhancement

**Blocked by:** None

**Value:** A change in one place does not leave another place behind.

**Problem:**

- The invite code: `server/api.js:48` and `server/backup-party.js:68`.
- The kinds of a content policy: `server/api.js:1116`, `server/backup.js:53` and `POLICY_KINDS` in
  `server/data/compendium.js`.
- The check of the initiative: `server/api.js:949` and `server/backup.js:529`. These two are different already. Only
  the backup lets `waiting` keep its `sidekick`, and `removed` loses its entries at the other end.

**Build:**

- One function or one list for each.
- Decide for the initiative which of the two is correct, with the tickets in `.scratch/at-the-table`.

**Accept when:**

- A test sends the same initiative through the API and through a backup. The result is the same.

## Comments

2026-12-28: `server/initiative-state.js` reads the initiative for the API and for a backup. A waiting monster is never
a sidekick, and the list of removed monsters keeps its newest entries. Two figures with one id get two ids. The invite
code, the readers of a line of text and the kinds of a content policy also have one place each.

2026-12-29: The final review found two rests. The block list had its own list of the kinds. A restored fight kept the
mark of a sidekick that does not travel with the party. Both are fixed.
