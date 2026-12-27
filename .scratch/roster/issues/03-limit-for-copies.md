# A copy of a character ignores the limit of characters (S)

**Status:** done

**Category:** bug

**Blocked by:** None

**Value:** The limit is the same for each way to get a new character.

**Problem:** A user can have a limited number of characters. The app checks this for a new character and for an
import, but not for a copy.

**Build:** The copy uses the same check and the same message.

**Accept when:**

- A copy above the limit gets the message of a new character.
- Each way to get a character uses one function for the check. The way back from the trash is one of them.

**Start:** `POST /api/characters/:id/clone` in `server/api.js`.

## Comments

2026-12-26:

- This finding comes from the work on the NPCs and on the tools for the table.

2026-12-27:

- A test in `test/server/trash.test.js` showed the error first: the copy of character 200 came into the list.
- Decision: The check is in `server/character-limit.js`. A new character, an import of one character, a copy, the trash
  and "Load a file" of the static edition and the hosted edition call it. The restore of a backup by the admin brings the
  data of a server back and has no limit, as before.
