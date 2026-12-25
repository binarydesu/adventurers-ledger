# The Foundry export has no use counters (S)

**Status:** ready-for-human

**Category:** enhancement

**Blocked by:** `.scratch/counters/issues/01-build-the-list.md`. It gives more value after `.scratch/feature-uses/issues/01-counters-from-the-text.md`.

**Value:** A player can spend and recover the uses of a feature in Foundry.

**Problem:** The export writes features as items without `system.uses`. The sheet already computes the maximum, the
spent uses and the rest for many of them. `docs/FOUNDRY.md` lists this under "Not mapped".

**Build:** Write `system.uses` with the maximum, the spent uses and the recovery to the item of the feature. A counter
without an item of its own, such as a class table column, goes to the feature that has the same name. If there is no
such feature, leave it out.

**Accept when:**

- The export of a character with spent uses has the correct maximum, spent uses and recovery.
- The import of this file gives the same spent uses.
- `docs/FOUNDRY.md` describes the mapping.
- A person opened the file in a running Foundry, and a rest there gives the uses back. The document says that nobody
  tested the export in a running Foundry yet, so do this test first.

**Not part of this ticket:** Active effects and activities. The files `foundry-*.json` of the 5etools copy have both in
the format of Foundry, so a later ticket can add them at run time.

**Start:** `shared/foundry.js`, `shared/foundry-import.js` and `computeResources` in `shared/engine/evaluate.js`.

## Comments

2026-12-25:

- The counters move into `shared/engine/counters.js` first. See `.scratch/counters/spec.md`.
