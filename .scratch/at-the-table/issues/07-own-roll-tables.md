# Own roll tables of the DM (M)

**Status:** done

**Category:** enhancement

**Blocked by:** `12-secret-rolls-of-the-dm.md`, `14-roll-on-a-table-of-the-books.md`

**Value:** The DM rolls on own tables, for example for rumors or random meetings.

**Problem:** The app rolls dice, but it has no tables of the DM.

**Build:** The page "Prepare" has a list "Roll tables". The DM makes a table with a name and one line for each result.
A line can start with a range such as "1-3". Without ranges, each line counts once. One click rolls in secret and
shows the line. "Show to the players" puts the result into the dice log of the party.

**Accept when:**

- A table with 6 lines rolls a d6. With ranges, the die has the highest number.
- A gap or an overlap in the ranges gives a message before the DM saves.
- The DM can paste a list with one result in each line.
- The tables belong to the DM and are there in each party of this DM. The page says so.
- Only the DM sees the tables and the results, until the DM shows a result. No answer for a player has a table.
- A DM has at most 100 tables with 100 lines each.
- The tables are in both kinds of backup.

**Notes:**

- The tables and the NPCs both belong to a DM. The second one of the two uses the store and the backup of the first
  one.

**Start:** `client/src/components/Encounters.jsx` (page "Prepare"), `shared/dice.js`, the store of the NPCs from
`.scratch/npcs/` if it is there already.

## Comments

2026-12-26:

- The idea comes from a comparison with COMP/CON, the companion app of the game Lancer. Its code has the GPL and this
  repository has the MIT license. Take ideas only, and copy no code, text or picture.
- The owner decided the open points.
- Decisions of the work: A table has the store and the backup of `shared/dm-docs.js`, as the NPCs. The server stores the
  lines with their numbers, and the form writes them as text again. A number at the start of a line can also be a part of
  the text ("3 wolves"). So a table has numbers when one line has a range or a sign such as "1.", or when all lines count
  from 1 without a gap. The form always says how it reads the table. A result needs a line for each number from 1. A line
  has at most 300 characters, because the dice log keeps no more.
