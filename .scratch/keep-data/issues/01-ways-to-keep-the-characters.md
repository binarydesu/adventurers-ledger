# The characters stay in the browser for a long time (M)

**Status:** done

**Category:** enhancement

**Blocked by:** None

**Value:** A user of an edition without a server does not lose characters, and knows how safe they are.

**Problem:** The characters are only in the database of the browser. The app asks for persistent storage, but nobody
sees the answer. Safari deletes the data of a page after 7 days without a visit. The only copy is a file that the user
must save by hand.

**Build:**

- A dialog "Keep your characters safe" shows whether the browser agreed to keep the data, and asks it again.
- In the hosted edition, it installs the app, or it has the steps for the home screen and the Dock.
- In Chrome and Edge, the app writes each change to a file in a folder of the user.

**Accept when:**

- The file has the newest state after a change, after a new start and after a new permission.
- A browser without data does not replace the file with an empty one.
- When the app cannot write, the page "Roster" says so and has the way to repair it.

## Comments

2026-12-27: All three parts are done. Tests: `test/hosted/keep.spec.js`. The tests use stand-ins for the windows of the
browser. Nobody tested it yet on a real iPhone, with the real window for the folder, or with a cloud program.
