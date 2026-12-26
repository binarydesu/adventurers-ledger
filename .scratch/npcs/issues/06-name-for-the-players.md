# A name for the players, and the real name during a fight (M)

**Status:** done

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

## Comments

2026-12-26:

- Done. The NPC stores `playersName`, and a combatant has a copy of it. `revealed: true` is the click. Each row has its own
  click, also when several rows come from one NPC.
- A roll from the stat block goes into the dice log with the name for the players in the place of the real name. So the
  DM can show the roll to the players later. In the planner and in the form, this is always so. In a fight, it is so until
  the click.
- A word of the real name counts as the real name. "Mira of the Moor" goes as a whole, and also "Mira" and "Moor" with a
  capital letter. A word that the name for the players also has can stay.
- The players do not get a picture whose file name has a word of the real name. They get it after the click.
- The report of a fight has the names that the players saw, because the DM can show the note to the players.
- The first NPC with a name for the players has no number when it comes alone. The next one has "2". This is as for monsters.
- "Show the real name" and "Hide it again" are steps for "Undo".
