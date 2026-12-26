# Attacks of an NPC with fields (M)

**Status:** done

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

## Comments

2026-12-26:

- Done. An entry of `action`, `bonus` or `reaction` is `{name, entries}` or `{name, attack}`. An attack is `{kind, toHit,
  reach, range, target, damage: [{dice, type}], extra}`. `extra` is a list of entries. `npcStat` writes the sentence from it,
  so the rest of the app sees no difference.
- `readAttack` takes a sentence only when `writeAttack` gives the same words again. Small slips of a book, such as "ranged
  20/60 ft.", do not count. All other attacks stay free text. With the data of version 2.42.0, 97 of 100 attacks fit.
- An attack has one more field, "Target", because the 2014 form says "one target" or "one creature". The 2024 form shows it
  only when a copy has one.
- The app computes the average of the damage. When a book has another average, the attack stays free text.
- The fields do not know a weapon or a spell in the 2024 form, because the sentence does not name it. A 2024 attack is
  stored as a weapon attack.
- "Change to an attack" on a free text that is no attack sets new fields and puts the text into "Extra".
- The rules version of a copy comes from the form of its attacks, then from its book, then from the party.
