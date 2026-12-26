# A target challenge rating for an NPC (L)

**Status:** ready-for-agent

**Category:** enhancement

**Blocked by:** `03-attacks-with-fields.md`, `04-empty-form.md`

**Spec:** `.scratch/npcs/spec.md`

**Build:** The form has a button "Change the challenge rating". The DM chooses a rating. A dialog shows the old and
the new value of the hit points, the armor class, each attack, the damage, the save DC and the proficiency bonus, each
with a check mark. "Apply" takes the checked ones.

**Accept when:**

- The new values follow the ratio of the averages of both ratings, for the rules version of the NPC.
- The averages come from the monsters in the data of the operator. The app has no numbers of its own.
- With fewer than 5 monsters at a rating, the app also takes the next ratings and says so. Without any monster, it
  offers no value.
- Hit points and damage stay a dice text that works, with the same kind of die, and the average fits it.
- The dialog lists the numbers in free text that did not change.
- An overwritten value has no check mark at the start.
- An NPC from an empty form gets the averages as a suggestion.
- A change to another rating and back gives nearly the same values. The test says how near.
- A test with real data changes ten monsters of the core books and compares them with the averages of the new rating.

**Notes:**

- Compute the averages once when the server builds the data, and send only the small table.

**Start:** `buildMonsterIndex` in `server/data/compendium.js`, `GET /api/data/game-tables` (pattern for data that only
the planner needs), `monsterAttacks` in `shared/engine/companions.js`.
