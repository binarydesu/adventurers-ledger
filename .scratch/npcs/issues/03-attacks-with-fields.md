# Attacks of an NPC with fields (M)

**Status:** ready-for-agent

**Category:** enhancement

**Blocked by:** `01-copy-a-monster.md`

**Spec:** `.scratch/npcs/spec.md`

**Build:** An action, bonus action or reaction is an attack or a free text. An attack has fields for its kind, bonus,
reach, range, up to three parts of damage and "Extra". The app writes the sentence from them, in the form of the rules
version. A copy of a monster reads its attacks into the fields.

**Accept when:**

- The sentence of an attack has the same facts as the one of the book, in the 2014 form and in the 2024 form.
- The text after the damage is in "Extra" and does not get lost.
- An attack that does not fit stays free text, and no number changes.
- The DM can turn an attack into free text. The sentence then stays as it is.
- A wrong dice text gives a message at its field.
- A test with real data reads all attacks of the core books, writes them again and compares bonus, reach, range and
  damage.

**Notes:**

- A damage with "or" is a second way to hit and no part of the sum. Keep it in "Extra".

**Start:** `monsterAttacks` in `shared/engine/companions.js` (it already reads the attacks), `shared/dice.js`.
