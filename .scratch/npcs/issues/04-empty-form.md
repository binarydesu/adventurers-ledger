# An NPC from an empty form, with computed values (M)

**Status:** ready-for-agent

**Category:** enhancement

**Blocked by:** `01-copy-a-monster.md`, `03-attacks-with-fields.md`

**Spec:** `.scratch/npcs/spec.md`

**Build:** "New NPC" offers "From a monster" and "Empty". The app computes the proficiency bonus from the challenge
rating, and saves, skills, passive Perception and the initiative from the scores. The DM chooses in which saves and
skills the NPC is proficient or has expertise. The hit points follow from the number of hit dice, the size and
Constitution.

**Accept when:**

- A new NPC needs only a name. All other fields have a value that works.
- A change of a score or of the challenge rating changes each computed value at once.
- An overwritten value has a mark, does not change by itself, and goes back with one click.
- A copy of a monster keeps the values of the book. A change of a score then changes only the values that are not
  overwritten, and the form says how many are.
- The rules version comes from the party, and the DM can change it.

**Start:** the form from ticket 01, `shared/engine/skills.js`, `shared/util.js`.
