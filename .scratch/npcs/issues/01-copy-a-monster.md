# The DM copies a monster to an NPC and changes it (L)

**Status:** ready-for-agent

**Category:** enhancement

**Blocked by:** None

**Spec:** `.scratch/npcs/spec.md`

**Build:** The page "Prepare" has a list "NPCs" below the encounters. "New NPC" opens the monster browser. The chosen
monster becomes a full copy with a form and a live preview. The form has the name, the private note, size and kind,
armor class, hit points, speeds, scores, saves, skills, senses, languages, defenses, the challenge rating, and lists
for traits, actions, bonus actions, reactions and legendary actions. In this ticket, all entries are free text.

**Accept when:**

- The DM copies, changes, duplicates and deletes an NPC. The list has a search when it is long.
- The NPC is there in each party of this DM. The page says so in one sentence.
- The NPC keeps all values when the source of the monster is not in the data any more.
- Another user gets "not found" for the NPC, and a player at the table of the static edition cannot call the routes.
- A second tab with an old state does not overwrite a newer one.
- The server checks each field, and too many or too large NPCs give a clear message.
- The NPCs are in both kinds of backup, and a backup without NPCs still loads.
- The form works with the keyboard and on a phone. It warns before the DM leaves it with changes that are not saved.
- `docs/FEATURES.md` and the change log name the NPCs.

**Notes:**

- The compact stat block keeps the tags of the texts, so it is enough for the copy. The raw monster is not necessary.
- The routes of the table of the static edition have a list of what a player may call. Do not add the routes for NPCs
  there.

**Start:** `server/encounters.js` (pattern for the routes), `server/store.js`, `server/backup.js`,
`client/src/backend/static/ledger.js` and `client/src/backend/static/store.js`, `buildMonsterStat` in
`server/data/monster-stat.js`, `client/src/components/Encounters.jsx`.
