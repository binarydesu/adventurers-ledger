# At the table

**Goal:** The app is as good during a session as it is before it. The DM runs a fight from one page.

**Rule for all tickets:** The app remembers things. People roll and decide at the table. The app does not apply an
attack of one figure to another one.

**Order:** The tickets 01 to 04 are the fight package, and 01 has the most value for the least work. The tickets 05 to
09 add single features. The tickets 10 and 11 are the NPCs of the DM. They come after 01, because they use its stat
block.

**For each ticket:**

- It works in all three editions. A new field in an answer to a player needs an entry in
  `client/src/backend/static/answers.js`.
- What the DM hides does not go to a player, also not in a live update.
- The controls follow `docs/UI-CHECKLIST.md`, and a new dialog has an entry in `test/phone-pages.mjs`.

**Not in this work:** statistics for all fights, achievements, accounts in a cloud and attacks that the app resolves by
itself.
