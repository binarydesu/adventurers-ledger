# The Foundry export has no bonus to the initiative (S)

**Status:** done

**Category:** bug

**Blocked by:** None

**Value:** The initiative in Foundry is the same as on the sheet.

**Problem:** The sheet adds feats, items and custom modifiers to the initiative. The file has no field for it, so
Foundry uses only the Dexterity modifier.

**Reproduce:** Export a character with Dexterity 14 and a custom modifier of 5 for the initiative.

Result: The sheet has +7. `system.attributes.init` is not in the file.

**Build:** Write the difference between the initiative of the sheet and the Dexterity modifier to the bonus field of
`system.attributes.init`. Check the name of the field and what Foundry adds by itself in the source of `dnd5e` 6.1.1.

**Accept when:**

- The example gives an initiative of +7 in the data of the actor.
- A character without a bonus has no wrong number.
- An import does not count the bonus twice.
- `docs/FOUNDRY.md` has the new line.

**Start:** The part `attributes` in `shared/foundry.js`.

## Comments

2026-12-25:

- This finding comes from the work on `.scratch/evaluate-audit/issues/07-check-bonus-misses-initiative.md`.
- The file has `system.attributes.init.bonus`. Foundry adds the Dexterity modifier and the exhaustion of the 2024 rules
  by itself, so the bonus has only the rest. The tests are in `test/unit/foundry-more.test.js`.
