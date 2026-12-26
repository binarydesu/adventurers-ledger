# Clocks for the progress of a danger or a plan (M)

**Status:** ready-for-agent

**Category:** enhancement

**Blocked by:** None

**Value:** The group sees how near a danger is, for example a ritual with 4 of 6 steps.

**Problem:** The DM writes such progress into the notes. The players do not see it change.

**Build:** The page "Notes" has a part "Clocks". The DM makes a clock with a name and 2 to 12 steps, and moves it with
plus and minus. A new clock is hidden until the DM shows it. The players see a visible clock on "Notes" and on top of
"Group", and it changes live.

**Accept when:**

- The DM makes, changes, moves, shows, hides and deletes a clock.
- A hidden clock is in no answer and in no live event for a player.
- The value is also there as text, for example "4 of 6", not only as a picture.
- A full clock has another color and the text "full". It does nothing else.
- Without a visible clock, "Group" looks as before. For the DM, "Group" shows the same clocks as for the players.
- A party has at most 20 clocks.
- The clocks are in the backup of the server and in the file of "Save all to a file".
- The page works at 320 px.

**Start:** `server/notes.js` as the pattern for hidden and visible entries, `client/src/pages/PartyNotes.jsx`,
`client/src/pages/Party.jsx`, `server/backup-party.js`, `client/src/backend/static/answers.js`.

## Comments

2026-12-26:

- The idea comes from a comparison with COMP/CON, the companion app of the game Lancer. Its code has the GPL and this
  repository has the MIT license. Take ideas only, and copy no code, text or picture.
- The owner decided the open points.
