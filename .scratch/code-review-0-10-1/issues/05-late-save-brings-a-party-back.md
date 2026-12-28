# A late save brings a deleted party back (S)

**Status:** done

**Category:** bug

**Blocked by:** None

**Value:** A deleted party stays deleted.

**Problem:** Some routes read the document before the body of the request, and save it after that. When somebody
deletes the party in between, the save writes it again. Places: `server/api.js:580`, `:600`, `:725`, `:820`, `:895`,
`:1017`, `:1030` and `server/notes.js:78`, `:91`. `PUT /api/parties/:id` is proved with a script, the others by
reading. The other route files read the document again after the body.

**Build:**

- Read the document after the body, or read it again before the save, as the other route files do.

**Accept when:**

- A test deletes the party while the body of the request is on its way. The answer is 404, and the party does not come
  back.
- The test covers one route of each file.

## Comments

2026-12-28: Done. Every route with a body reads the party or the character again after it. A test deletes the document
while the body is on its way.
