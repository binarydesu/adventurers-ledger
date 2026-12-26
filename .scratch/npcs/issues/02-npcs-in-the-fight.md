# NPCs in the planner and in the initiative (M)

**Status:** done

**Category:** enhancement

**Blocked by:** `01-copy-a-monster.md`, `.scratch/at-the-table/issues/01-stat-block-in-the-initiative.md`

**Spec:** `.scratch/npcs/spec.md`

**Build:** The search for monsters in an encounter and in the initiative also finds the NPCs of the DM, with a label
"NPC". An encounter with an NPC goes to the initiative like any other.

**Accept when:**

- An NPC counts for the difficulty with its challenge rating. Without a rating, the planner says so.
- In the initiative, the NPC has its hit points, its armor class and its bonus. A click on its name opens its stat
  block.
- A change of the NPC does not change the values of a fight that runs. The stat block shows the new state.
- Before the DM deletes an NPC, the app names the encounters that have it.
- A deleted NPC is in the encounter with the label "deleted", still counts for the difficulty, and does not go to the
  initiative. A fight that runs keeps its values.
- No answer and no live event for a player has the id of an NPC. Tests cover the server and the table.
- Suggestions for encounters do not use NPCs.

**Notes:**

- A backup can have an encounter with an NPC that is not in the backup. It then counts as deleted.

**Start:** `parseEncounter` in `shared/encounter-plan.js`, `toInitiative` in `client/src/components/Encounters.jsx`,
`shared/initiative.js`, `redactInitiative` and `validateInitiative` in `server/api.js`, `readInitiative` in
`client/src/backend/static/answers.js`.

## Comments

2026-12-26:

- Done. An NPC in an encounter is `{npcId, name, cr, count, arrives}` without `key`. A combatant has `npcId`, and its
  `monsterKey` is null.
- In the monster browser, an NPC has "NPC" as its source. So the filter for the source also finds only the NPCs.
- An encounter shows the name and the rating of the NPC of now. When the DM deletes the NPC, the server writes its last
  name and rating into the encounters of all parties of this DM.
- `GET /api/npcs/:npcId/encounters` gives the encounters for the question before the deletion.
- The bonus for the initiative is the Dexterity modifier (`npcInit` in `shared/npc.js`). Ticket 04 can change it there.
- An NPC without a challenge rating is in the line "Monsters without a challenge rating are not in the sum".
- The rolls from the stat block beside the form of an NPC are always secret.
