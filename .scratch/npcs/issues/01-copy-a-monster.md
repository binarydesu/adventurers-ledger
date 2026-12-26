# The DM copies a monster to an NPC and changes it (L)

**Status:** done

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

## Comments

2026-12-26:

- Done. `shared/npc.js` has the form of an NPC and the check of each field. The fields have the names of the 5etools
  format. `npcStat` gives the same kind of stat block as `buildMonsterStat` for a monster, with an empty source and without
  the private note.
- `shared/dm-docs.js` lists the kinds of documents that belong to a DM. A second kind needs a line there, its routes and
  its name in the summaries of the two backups.
- Routes: `GET /api/npcs` (short rows), `GET /api/npcs/:id`, `POST /api/npcs` with `{data}`, `PUT /api/npcs/:id` with
  `{version, data}`, and `DELETE /api/npcs/:id`. An old version gives 409.
- The copy is a draft in the form until the DM saves it. A draft without a change closes without a question.
- An NPC has at most 23,000 characters in its texts. A stat block of a monster never has more.
- The texts in the form have the tags in square brackets, for example `[2d6 + 3]`. The form keeps the tag behind each text,
  so a link to a spell stays a link. The DM can type dice, a bonus or a DC in brackets, and they can be rolled.
- The list has a search from the ninth NPC.
- A bundle of the server backup has `npcs` only when there is one, so an older server can read a bundle without NPCs.
- The summary of a restore shows only the number of NPCs to the admin, not their names.
- "Recharge 5–6" was only "5" in the names of actions. This was older than the ticket, and the copy needed it.
