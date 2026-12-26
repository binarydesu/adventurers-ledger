# A picture for an NPC (S)

**Status:** done

**Category:** enhancement

**Blocked by:** `02-npcs-in-the-fight.md`

**Spec:** `.scratch/npcs/spec.md`

**Build:** The form has a field "Picture". The DM chooses a monster of the data, and the NPC uses its picture. A copy
has the picture of its monster from the start. The DM can remove it.

**Accept when:**

- The picture is in the list of NPCs, in the planner and in the initiative, also for the players.
- There is no upload and no field for an address.
- A picture that is not in the data any more leaves the usual empty place.
- The address of the picture passes the same check as the one of a monster.

**Notes:**

- The file name of a picture can have the name of the monster. For an NPC with a name for the players, the form says
  so.

**Start:** `monsterToken` in `server/data/compendium.js`, `IMAGE_PATH_RE` in `server/api.js`, `Token` in the client.

## Comments

2026-12-26:

- Done. The NPC stores `token`, the path of the picture. A combatant has a copy of it, as a combatant from a monster.
- `IMAGE_PATH_RE` is in `shared/util.js` now, because `parseNpc` uses it too. `server/data/loader.js` still exports it.
- A monster without a picture gives a message, and the list stays open.
- The hint below the picture shows only for an NPC with a name for the players. When the file name has a word of the real
  name, the hint says that the players get the picture after "Show the real name".
- In the encounters, only the NPCs have a picture. The short list of monsters that the page loads has no pictures.
- When no picture loads, for example in a copy of the data without pictures, the lists have no empty space for them.
- NPCs from before this change have no picture. The DM can choose one in the form.
