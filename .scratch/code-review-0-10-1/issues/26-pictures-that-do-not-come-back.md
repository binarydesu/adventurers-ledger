# Pictures at the table are missing until a reload (S)

**Status:** done

**Category:** bug

**Blocked by:** None

**Value:** Each player sees the pictures of the party.

**Problem:**

- `client/src/backend/static/app.js:137`: when the request for a picture fails, the app does not ask for it again.
- An event with a new picture of a character does not start the request (`Party.jsx:250`).
- After the DM loads a file with a newer version of an own character, the event has an empty look and no level
  (`ledger.js:269`). The page of a player shows no picture and level 0 until it loads again. `server/api.js:192` sends
  both.

**Build:**

- Forget the request when it fails.
- Ask for the picture also after an event.
- Send the same fields as `server/api.js`.

**Accept when:**

- A test in `test/table-pair.mjs` for each of the three cases.

## Comments

2026-12-28: Done. The event has one function now, characterEvent in shared/character.js.
