# Four species have a wrong natural armor (S)

**Status:** done

**Category:** bug

**Blocked by:** None

**Value:** A player of these species sees the correct armor class.

**Problem:** `parseNaturalArmor` knows only some forms of the sentence. One species leaves out the word "your" before
the ability, and the engine then forgets the modifier. Two species have a bonus to the armor class and no formula. One
species has the formula in a trait that `NATURAL_ARMOR_TRAITS` does not name.

**Reproduce:** Evaluate a character with Dexterity 14 and without armor of the species `lizardfolk|mpmm`,
`lizardfolk|dmg`, `troglodyte|dmg` and `goblin|psz`.

Result: `lizardfolk|mpmm` has 13. Correct is 15. The other three have 12, without any natural armor.

**Build:** Read these forms too.

**Accept when:**

- `lizardfolk|mpmm` has 13 plus the Dexterity modifier.
- The other three species have the value of their text.
- All other species keep their values. Compare each species in both rulesets, without armor, with armor and with a
  shield.
- A bonus to the armor class counts in the same way as in the text, also beside worn armor if the text allows it.

**Start:** `parseNaturalArmor` in `shared/engine/evaluate.js`, `NATURAL_ARMOR_TRAITS` in `shared/engine/curated.js`,
and `test/realdata/natural-armor.test.js`.

## Comments

2026-12-25:

- Checked with a local 5etools copy, version 2.42.0.
- This finding comes from the work on ticket 17.
- Done: the four species have the value of their text. A comparison of all 429 species and variants, in both rulesets and with five sets of armor, shows no other change, except in the three tribes and one subrace of the goblin with the same trait.
- A test in `test/unit/species-values.test.js` expected no effect for "+3 bonus to Armor Class". It now expects the bonus.
