# The Foundry export drops an immunity to a homebrew condition (XS)

**Status:** done

**Category:** bug

**Blocked by:** None

**Value:** The actor in Foundry names each immunity of the character.

**Problem:** `system.traits.ci` gets only the conditions that Foundry knows. The export drops each other name. For
damage, such a name goes into the field `custom`.

**Reproduce:** Export a character with an own immunity to a condition "dazed".

Result: The sheet shows it. `system.traits.ci` is `{value: [], custom: ""}`.

**Data:** All conditions of the official data are known. Only homebrew can have this fault.

**Build:** Write the unknown names into `ci.custom`, as for `dr` and `di`.

**Accept when:**

- The example has the name in `ci.custom`.
- The conditions that Foundry knows stay in `ci.value`.
- The text has a limit, as for damage.

**Start:** `ci` in `exportFoundryActor`, `shared/foundry.js`.

## Comments

2026-12-25:

- This finding comes from the work on `.scratch/feature-uses/issues/05-own-resistances.md`.

2026-12-26:

- The names go into `ci.custom` with a semicolon between them and with a limit of 200 characters, as for `dr` and `di`. `ci` has this field in version 6.1.1 and in version 5.3.0 (`simple-trait-field.mjs`).
