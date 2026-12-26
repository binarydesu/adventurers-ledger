# A trash for deleted characters (M)

**Status:** needs-triage

**Category:** enhancement

**Blocked by:** None

**Value:** A character that somebody deleted by mistake comes back with one click.

**Problem:** The app asks before it deletes a character. After that, the character is gone. Only a backup helps.

**Build:** "Delete" moves a character to a trash. The trash is a list on the page "Roster" with "Restore" and "Delete
for good". The app removes a character from the trash after 30 days.

**Accept when:**

- A restored character is as it was before, but it is in no party.
- A character in the trash is in no list, no party and no search.
- The trash works in all editions, and also after a restart of the server.
- A new character is still possible when the trash is full.

**Open points:**

1. Are 30 days right?
2. Do the backups hold the trash? Recommendation: no.
3. Does a player who deletes the own account also delete the trash? It must, so a test covers it.

**Start:** The route `DELETE /api/characters/:id` in `server/api.js`, `client/src/pages/Roster.jsx`,
`client/src/backend/static/ledger.js`, `server/backup.js`.

## Comments

2026-12-26:

- The idea comes from a comparison with COMP/CON, the companion app of the game Lancer. Its code has the GPL and this
  repository has the MIT license. Take ideas only, and copy no code, text or picture.
