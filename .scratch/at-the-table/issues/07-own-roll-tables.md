# Own roll tables of the DM (M)

**Status:** needs-triage

**Category:** enhancement

**Blocked by:** None

**Value:** The DM rolls on own tables, for example for rumors or random meetings.

**Problem:** The app rolls dice, but it has no tables of the DM.

**Build:** The DM makes a table with a name and one line for each result. The app takes the die from the number of the
lines or from ranges such as "1-3". One click rolls and shows the line. The DM can show the result to the players.

**Accept when:**

- A table with 6 lines rolls a d6. Ranges give the die of the highest number.
- A gap or an overlap in the ranges gives a message before the DM saves.
- Only the DM sees the tables and the results, until the DM shows a result.
- The tables are in both kinds of backup.

**Open points:**

1. Can the DM also use the tables of the game data? Recommendation: later, in a ticket of its own.
2. How does a result go to the players? Recommendation: as a line in "Rolls".

**Start:** `client/src/components/Encounters.jsx` (page "Prepare"), `shared/dice.js`, `server/notes.js`.

## Comments

2026-12-26:

- The idea comes from a comparison with COMP/CON, the companion app of the game Lancer. Its code has the GPL and this
  repository has the MIT license. Take ideas only, and copy no code, text or picture.
