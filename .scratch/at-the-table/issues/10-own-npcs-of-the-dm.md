# The DM builds own NPCs (L)

**Status:** wontfix

**Category:** enhancement

**Blocked by:** `01-stat-block-in-the-initiative.md`

**Value:** The DM has own figures with a full stat block, and uses them in each fight like a monster of the books.

**Problem:** In the initiative, the DM can type a name, the initiative, the hit points and the armor class of an own
figure. It has no attacks, no traits and no saves, and it is gone after the fight. The planner takes only monsters of
the game data. A homebrew file is the only way to a full stat block, and the DM writes it outside the app.

**Build:** The page "Prepare" gets a list "NPCs". The DM starts an NPC in one of two ways:

- From a monster of the data: the app takes over its values, and the DM changes what is different.
- From an empty form.

The form has the name, the kind and size, the armor class, the hit points, the speeds, the six ability scores, saves and
skills, resistances and immunities, the challenge rating, and lists for traits, actions, bonus actions, reactions and
legendary actions. A live preview shows the stat block. The planner and the initiative offer the NPCs in the same search
as the monsters, with a label "Own".

**Accept when:**

- The DM makes, copies, changes and deletes an NPC.
- An NPC from a monster keeps its values when the source of the monster is not in the data any more.
- An NPC is in the planner with its challenge rating, and in the initiative with its hit points, armor class and bonus.
- Its name in the initiative opens its stat block.
- A change of the NPC does not change a fight that runs.
- Bonuses of saves and skills follow from the scores and the challenge rating. The DM can overwrite each of them.
- No answer to a player has an NPC of the DM. In the initiative, the players see what they see of a monster.
- The NPCs are in the backup of the server and in the file of "Save all to a file".
- The server checks each field and has limits for the number and the size of the NPCs.
- The form works on a phone.

**Open points:**

1. Do the NPCs belong to one party or to the DM? Recommendation: to the DM, so that each party can use them. The
   encounters belong to a party, so this is a new place in the store.
2. Is an export as a 5etools homebrew file a part of this? Recommendation: a ticket of its own. The fields must have
   names that fit this format from the start.
3. Can an NPC have a picture? Recommendation: the picture of its monster first, an own one later.
4. How large is the first version? Recommendation: start only from a monster, then add the empty form.

**Start:** `server/encounters.js` and `parseEncounter` in `shared/encounter-plan.js` (pattern for data that only the DM
sees), `MonsterView` in `client/src/components/Companions.jsx`, `client/src/lib/monster-list.js`,
`server/backup-party.js`, `client/src/backend/static/ledger.js`.

## Comments

2026-12-26:

- The owner asked for this after a comparison with COMP/CON, the companion app of the game Lancer. Its code has the GPL
  and this repository has the MIT license. Take ideas only, and copy no code, text or picture.

2026-12-26, decisions of the owner, round 1:

- An NPC belongs to the DM and is there in each party of this DM. This answers open point 1.
- An NPC has a stat block and a note that only the DM sees. A person without a stat block belongs in the notes.
- The first version has both ways to start: from a monster and from an empty form. This answers open point 4.
- An NPC from a monster is a full copy. A backup then has text of the books.
- An attack has fields for the bonus, the reach or range, the damage and its type. The app writes the sentence from them.
  All other entries are free text.
- A change of an NPC does not change the values of a fight that runs. The open stat block shows the new state.
- Players do not get an NPC in the first version, also not as a companion.

2026-12-26, decisions of the owner, round 2:

- The app computes saves, skills, passive Perception and the initiative from the scores and the challenge rating. The
  DM can overwrite each value. An overwritten value has a mark and can go back. A copy of a monster keeps the values
  of the book until the DM changes something.
- The list is on the page "Prepare" below the encounters. It is the same list in each party of the DM, and the page
  says so.
- Spells are text. A search puts a spell into the text as a link. A real choice of spells is a later ticket.
- Before the app deletes an NPC, it names the encounters that have it. After that, the encounter shows its name and
  its challenge rating with the label "deleted". A fight that runs keeps its values, and only the stat block is gone.
- An NPC has an optional name for the players. When it is empty, the players see the normal name.
- An NPC can have the picture of any monster of the data. A copy of a monster has its picture from the start. There is
  no upload. This answers open point 3.
- There is no export of a single NPC in the first version. The fields stay near the 5etools format. This answers open
  point 2.

2026-12-26, replaced:

- The work is in `.scratch/npcs/`, with a spec and eight tickets. Do not use this ticket.
