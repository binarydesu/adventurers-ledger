# The PDF can cut a long weapon proficiency (XS)

**Status:** done

**Category:** bug

**Blocked by:** None

**Value:** The player reads the complete name of a proficiency.

**Problem:** The PDF cuts each proficiency at 40 characters. The text for weapons by property can be longer, and then
its end is missing.

**Build:** Give these texts more room, or break the line.

**Accept when:**

- A homebrew filter with two categories and three properties is complete in the PDF.
- A proficiency from untrusted data still has a limit.
- The sheets with official data look the same as before.

**Start:** The proficiencies in `shared/sheet-pdf.js`, and `describeWeaponFilter` in `shared/engine/evaluate.js`.

## Comments

2026-12-25:

- The texts of the official classes fit. Only homebrew can have this fault.
- This finding comes from the work on `.scratch/evaluate-audit/issues/18-weapon-filters-are-not-on-the-sheet.md`.
- Done: a weapon proficiency has room for 160 characters in the PDF and on the official sheet. The other proficiencies keep their limits.
- 300 random characters with the official data give the same PDF as before.
