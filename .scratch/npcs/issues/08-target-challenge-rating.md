# A target challenge rating for an NPC (L)

**Status:** done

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

## Comments

2026-12-26:

- Done. The rules are in `shared/npc-rating.js` and `shared/npc-numbers.js`. The averages are in
  `server/data/monster-averages.js`. They go to the browser as `monsterAverages` in the answer of `/api/data/game-tables`.
- The averages count each official monster once, also one with many attacks. Homebrew does not count, because an upload
  would change the values for each DM. The damage is the damage of one hit, not of a round.
- Each value looks for its own 5 monsters. Many monsters have no save DC, so this value can need more ratings than the hit
  points. The row then says so.
- The proficiency bonus follows the rating by the rule, not by an average. Without a check mark, the old bonus becomes an
  overwritten value. Saves, skills, initiative and passive Perception follow the bonus as in the form.
- A save DC is in a text. The app changes a DC tag beside a saving throw and leaves the DC of a check or an escape. Each
  different DC has one row.
- An NPC from an empty form gets the averages while its rating is 0, or while its armor class and its hit dice are the ones
  of the empty form. After that, the DM has chosen values, and the ratio counts, as for a copy. An NPC without a rating also
  gets the averages.
- One die is the lowest damage. Dice without a bonus get none, so their average is up to half a die away. The next damage
  part of the same attack makes this good.
- Another rating and back: the hit points are at most one hit die away, and all other values at most 1.
- The list of free texts has only sentences with dice, a DC, a bonus, an armor class, damage or hit points. Distances and
  times are not in it.
- A sidekick has no button for another rating. Its strength follows its level, and the levels would not fit new hit points.
