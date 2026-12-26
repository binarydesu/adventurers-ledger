# Two species traits with a choice or a bonus are not on the sheet (S)

**Status:** done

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

2026-12-26:

- The engine reads the options from the text of the trait: "At 5th level, choose one of the following options:" and the list after it. No other species of the local copy has this form. A choice for a time gives no Decision.
- The new ids are `species:option:<trait>:<level>`. An existing simic hybrid has one or two open Decisions more, and all its other values stay.
- The sheet has no value for gliding. The chosen enhancement stands on the sheet as a trait of its own, with its text.
- The bonus "when you're not wearing heavy armor" now counts for each trait with natural armor, not only for this species.
- The enhancement with the acid has no counter for its uses. The counters read no texts of species.
