# Weapons that a class gives by property are not on the sheet (S)

**Status:** done

**Category:** bug

**Blocked by:** None

**Value:** The player sees all weapon proficiencies.

**Problem:** Some classes give weapons with a filter, for example martial weapons with one of two properties. The engine stores
this in `prof.weaponFilters`. The attacks use it, but `sheet.proficiencies` does not have it. So the sheet, the print
view, the PDF and the Foundry export do not name these weapons.

**Reproduce:** Evaluate a 2024 rogue 1.

Result: The sheet names only simple weapons. The attack with a rapier has the proficiency bonus.

**Build:** Add a short text for each filter to the weapon proficiencies, for example "Martial weapons (Finesse or Light)".

**Accept when:**

- The 2024 rogue and the 2024 monk show their martial weapons with the properties.
- The sheet, the print view and the PDF show the text.
- The Foundry export does not write a wrong key. If Foundry has no value for the filter, the text goes to the custom field.
- A class without a filter shows the same as before.

**Start:** `readWeaponFilter`, `isProficientWeapon` and `computeSheet` in `shared/engine/evaluate.js`. `describeProfObject` shows such
a filter only as "All".

## Comments

2026-12-25:

- Checked with a local 5etools copy, version 2.42.0.
- This finding comes from the work on ticket 04.
- Done: `proficiencies.weaponNames` has a text for each filter, so all pages and exports show it. Foundry gets it in the custom field.
- A filter that has only categories counts as these categories.
