# Two subclasses have no formula for the armor class without armor (XS)

**Status:** done

**Category:** bug

**Blocked by:** None

**Value:** Each subclass with its own armor class without armor has it on the sheet.

**Problem:** `AC_FORMULAS` has no row for "Genie's Splendor" of the paladin of the Noble Genies and for "Immortal
Durability" of the immortal mystic. The sheet uses 10 plus Dexterity.

**Reproduce:** Build a paladin of level 3 (2024 rules, Noble Genies) with Dexterity 14 and Charisma 16. Build an
immortal mystic of level 3 with Dexterity 14 and Constitution 14.

Result: Both have an armor class of 12. Correct are 15 and 14.

**Data:** Yes, `paladin|xphb` with `frhof`, and `mystic|uathemysticclass`. Checked with a local 5etools copy, version
2.42.0.

**Build:** Add the rows. Look through the features of all official subclasses for other formulas of this kind.

**Accept when:**

- Both examples have the correct armor class.
- The text of the feature decides about armor and a shield.
- A real-data test lists all official features with such a formula, so a new one is noticed.

**Start:** `AC_FORMULAS` in `shared/engine/curated.js`.

## Comments

2026-12-25:

- This finding comes from the work on `.scratch/evaluate-audit/issues/22-features-behind-two-references.md`.

2026-12-26:

- Done: `AC_FORMULAS` has both rows. A shield counts for "Genie's Splendor" and not for "Immortal Durability".
- `test/realdata/armor-class-formulas.test.js` reads the formula from the text of each official class feature and compares it with the table. It found no other missing row.
