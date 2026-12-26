# A picture for an NPC (S)

**Status:** ready-for-agent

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
