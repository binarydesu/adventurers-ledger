# An NPC from an empty form, with computed values (M)

**Status:** done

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

## Comments

2026-12-26:

- Done. The rules are in `shared/npc-values.js`. An NPC has four more fields: `pb`, `initiative`, `prof: {save: {dex: 1},
  skill: {stealth: 2}, initiative: 0}` and `own`, the keys of the overwritten values ("pb", "save.dex", "skill.stealth",
  "initiative", "passive", "hpDice", "hp").
- `parseNpc` computes each value that is not in `own`. Tickets 08 and 09 change a score, `cr`, the hit dice or `own`, and then
  call `parseNpc`. The rule for the proficiency bonus is at one place, in `computedValue`. There, the level of a sidekick
  can take the place of the challenge rating.
- An NPC without `own` keeps its values. A value that differs from the computed one counts as overwritten, as for a copy.
- The number of hit dice is not a field of its own. It is the number in `hp.formula`. Other hit dice or a text there count as
  overwritten.
- The initiative has a proficiency too, because the 2024 stat blocks use it. Without it, a third of the 2024 monsters had an
  overwritten initiative. With it, 9 of 953 monsters of both monster books have an overwritten value.
- The stat block now has the initiative, also for a monster.
- An empty form is a Medium humanoid with challenge rating 0, armor class 10, 1 hit die and a speed of 30 feet. The app does not
  compute the armor class.
- An empty field of a computed value goes back to the computed value when the DM leaves it.
- A change of the rules version changes only the sentence of an attack with fields.
