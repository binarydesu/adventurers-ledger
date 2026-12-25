# Two species have no natural armor (S)

**Status:** done

**Category:** bug

**Blocked by:** None

**Value:** A player of these species sees the correct armor class.

**Problem:** `parseNaturalArmor` finds the number only behind the letters "AC". Two official traits write "Armor Class". Their
names are in `NATURAL_ARMOR_TRAITS`, but the character gets no natural armor, and nothing says so.

**Reproduce:** Evaluate a character of the species `thri-kreen|aag` or `autognome|aag` with Dexterity 14 and without armor.

Result: Armor class 12. Correct is 15.

**Build:** Read "Armor Class" in the same way as "AC".

**Accept when:**

- Both species get 13 plus the Dexterity modifier, in the 2014 and the 2024 rules.
- The other species with natural armor keep their values.
- A test in `test/realdata` checks that each trait in `NATURAL_ARMOR_TRAITS` whose text names an armor class gives a formula.

**Start:** `parseNaturalArmor` in `shared/engine/evaluate.js` and `NATURAL_ARMOR_TRAITS` in `shared/engine/curated.js`.

## Comments

2026-12-25:

- Checked with a local 5etools copy, version 2.42.0.
- The Foundry export takes the armor class from the sheet, so check it too.
- Done: the engine reads "Armor Class" like "AC". With real data, only these two species change.
- A shield counts too. Worn armor replaces this natural armor, because the text does not allow both.
