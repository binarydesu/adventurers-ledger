# A write error of the server does not reach the user (M)

**Status:** done

**Category:** bug

**Blocked by:** None

**Value:** The app says that a change is not saved, when it is not saved.

**Problem:** `put` and `save` in `server/store.js:78` and `:113` only log an error. With a data folder that the server
cannot write, `POST /api/parties` answers 201. When the trash cannot be written, a deleted party is gone after a
restart. The save queue of the client tries again on status 500, but never gets it.

**Build:**

- The promise of a write rejects for the caller. The queue of the file still goes on with the next write.
- The API answers 500 with a text that the client shows.
- A delete keeps the old file until the copy in the trash is on the disk.

**Accept when:**

- A test with a folder that cannot be written gets status 500 for a new document, for a change and for a delete.
- The document is still there after a restart.
- A later write works again when the folder can be written.

## Comments

2026-12-28: Done. After an error, the memory goes back to the state of the disk, so a second try of the client works.
The file of the logins is an exception, because an admin must get in with a full disk. Tests:
`test/server/write-errors.test.js`.

2026-12-29: The final review found the same fault in "Join" and "Leave". Both now undo the save that worked, so a
second try works.
