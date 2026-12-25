# Two species traits with a choice or a bonus are not on the sheet (S)

**Status:** ready-for-agent

**Category:** bug

**Blocked by:** None

**Value:** The enhancements of the simic hybrid and the bonus of the taunka are on the sheet.

**Problem:** The enhancements of the simic hybrid (`GGR`) at levels 1 and 5 are only text. The app asks no question,
so their speeds and the bonus to the armor class are missing. The text of the taunka (`tauren|wow`) gives a permanent
bonus of 1 to the armor class, and the name of the trait is not in `NATURAL_ARMOR_TRAITS`.

**Data:** Yes. Checked with a local 5etools copy, version 2.42.0.

**Build:** Add a Decision for the enhancements, with the values that are always on. Add the trait of the taunka.

**Accept when:**

- A simic hybrid picks one enhancement at level 1 and one at level 5.
- The climbing, swimming or gliding values and the carapace have the effect of their text.
- A taunka with Dexterity 14 has an armor class of 13.
- Other species stay as they are.

**Start:** `processSpecies` and `naturalArmorBonus` in `shared/engine/evaluate.js`, `NATURAL_ARMOR_TRAITS` in
`shared/engine/curated.js`.

## Comments

2026-12-25:

- This finding comes from the work on the tickets 23, 24 and 26 to 28 of `.scratch/evaluate-audit/`.
