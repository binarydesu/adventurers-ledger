# A damaged users.json looks like a new installation (S)

**Status:** done

**Category:** bug

**Blocked by:** None

**Value:** A typing error in the file does not cost the accounts.

**Problem:** `SingleFile.load` in `server/store.js:106` uses the default for each error. A damaged `users.json` gives
0 accounts and the setup page. The next save writes over the file. `docs/MAINTENANCE.md` allows a change of this file
by hand.

**Build:**

- Use the default only when the file does not exist.
- For any other error, stop the start with the name of the file and the reason. Do not change the file.

**Accept when:**

- A test starts the server with a damaged file. The start stops, and the file is the same as before.
- A start without the file still opens the setup page.

## Comments

2026-12-28: Done for the accounts and the settings. A damaged file of the logins only means a new login. Tests:
`test/server/write-errors.test.js`.
