# A trash for deleted characters (M)

**Status:** done

**Category:** enhancement

**Blocked by:** None

**Value:** A character that somebody deleted by mistake comes back with one click.

**Problem:** The app asks before it deletes a character. After that, the character is gone. Only a backup helps.

**Build:** "Delete" moves a character to the trash. At the end of the page "Roster", a line "Deleted characters (2)"
opens the list with "Restore" and "Delete for good". The app deletes a character for good after 30 days. The line is
there only when the trash has something.

**Accept when:**

- A restored character is as it was before, but it is in no party. The player joins again.
- A character in the trash is in no list, no party, no search and no count of a limit. Only its owner sees it in the
  trash.
- The list says when each character goes away for good.
- The trash works in all editions, and also after a restart of the server.
- A full trash does not stop a new character or a deletion. The oldest one then goes first.
- No kind of backup has the trash. A restore of a backup does not empty it.
- The confirmation before the deletion says that the character stays in the trash for 30 days.
- "Discard" in the builder and "Delete for good" delete at once.

**Start:** the route `DELETE /api/characters/:id` in `server/api.js`, `server/store.js`,
`client/src/pages/Roster.jsx`, `client/src/backend/static/ledger.js`, `server/backup.js`.

## Comments

2026-12-26:

- The idea comes from a comparison with COMP/CON, the companion app of the game Lancer. Its code has the GPL and this
  repository has the MIT license. Take ideas only, and copy no code, text or picture.
- The owner decided the open points.

2026-12-26, decisions during the work:

- The trash is a collection of its own (`server/trash.js`), not a flag. So no list, limit, party or backup sees it.
- It has the last 50 characters of each owner.
- A restored character keeps its id. When a backup brought the same character back before, it gets a new id and stands
  beside the other one.
- A restore needs a free place: with 200 characters, it says that the limit is reached.
- `scripts/backup.mjs` leaves the folder `trash` out too.
