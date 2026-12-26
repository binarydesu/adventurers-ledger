# A name for the players, and the real name during a fight (M)

**Status:** ready-for-agent

**Category:** enhancement

**Blocked by:** `02-npcs-in-the-fight.md`

**Spec:** `.scratch/npcs/spec.md`

**Build:** An NPC has an optional field "Name for players". In the initiative, the DM sees both names, and the players
see only this one. The row of the NPC has a button "Show the real name". The DM can take it back.

**Accept when:**

- The players see the real name only after the click, and then at once.
- Before the click, the real name is in no answer, in no live event and in no picture address that a player gets.
  Tests cover the server and the table.
- Several NPCs with one name for the players have numbers of their own.
- The click counts for this fight. The next fight starts with the name for the players again.
- A change of the name in the list of NPCs does not change a fight that runs.
- An empty field means that the players see the normal name, and the button is not there.

**Start:** `redactInitiative` and `validateInitiative` in `server/api.js`, `numbered` in `shared/initiative.js`,
`CombatantRow` in `client/src/pages/Initiative.jsx`.
