# Clocks for the progress of a danger or a plan (M)

**Status:** needs-triage

**Category:** enhancement

**Blocked by:** None

**Value:** The group sees how near a danger is, for example a ritual with 4 of 6 steps.

**Problem:** The DM writes such progress into the notes. The players do not see it change.

**Build:** The DM makes a clock with a name and 2 to 12 steps, and moves it with plus and minus. A clock is hidden until
the DM shows it. A visible one changes live for the players.

**Accept when:**

- The DM makes, moves, shows, hides and deletes a clock.
- A hidden clock is in no answer to a player.
- The value is also there as text, not only as a picture.
- The clocks are in the backup of the server and in the file of "Save all to a file".

**Open points:**

1. Where do the clocks stand? Recommendation: on top of the page "Notes", and the visible ones also on "Group".
2. Does a full clock do something? Recommendation: no, it only has another color and the text "full".
3. Glossary: the new term "Clock" needs an entry in `GLOSSARY.md`.

**Start:** `server/notes.js` as the pattern for hidden and visible entries, `client/src/pages/PartyNotes.jsx`,
`server/backup-party.js`.

## Comments

2026-12-26:

- The idea comes from a comparison with COMP/CON, the companion app of the game Lancer. Its code has the GPL and this
  repository has the MIT license. Take ideas only, and copy no code, text or picture.
