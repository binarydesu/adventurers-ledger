# Heavy armor without enough Strength lowers the speed twice in Foundry 6 (S)

**Status:** done

**Category:** bug

**Blocked by:** None

**Value:** The character has the same speed in the sheet and in Foundry.

**Problem:** The sheet takes 10 feet off for heavy armor without enough Strength, and the file has this speed. Version
6.1.1 of `dnd5e` takes 10 feet off again (`prepareMovement` in `module/data/actor/templates/attributes.mjs`). Version
5.3.0 does not do it.

**Reproduce:** Export a character with Strength 10 in heavy armor that needs Strength 13.

Result: The file has a speed of 20. Foundry makes 10 of it.

**Data:** Yes. Checked with a local 5etools copy, version 2.42.0.

**Build:** Tell Foundry not to do it again, for example with the flag `ignoreArmorSpeedReduction`. This works for both
versions. A dwarf of the 2014 rules has no such reduction.

**Accept when:**

- The speed in the file and what version 6.1.1 makes of it are the speed of the sheet.
- The result is also correct in version 5.3.0.
- `docs/FOUNDRY.md` describes it, and ticket 02 has a step for it.

**Start:** The armor branch and the flags in `exportFoundryActor`, `shared/foundry.js`.

## Comments

2026-12-25:

- This finding comes from the work on the tickets of `.scratch/foundry-export/`.
- What Foundry does comes from reading its code.

2026-12-26:

- The actor has the flag `flags.dnd5e.ignoreArmorSpeedReduction` when it wears armor that needs more Strength than it has. Version 6.1.1 reads it (`prepareMovement`). Version 5.3.0 has neither the reduction nor the flag.
- A dwarf of the 2014 rules gets the flag too, because Foundry does not know the exception. Without the armor, the file has no flag, so Foundry lowers the speed when the player puts it on later.
- When the player takes the armor off in Foundry, the speed of the file stays. `docs/FOUNDRY.md` says so.
- The behavior comes from the source at both tags. Step 15 of ticket 02 checks it in a running Foundry.
