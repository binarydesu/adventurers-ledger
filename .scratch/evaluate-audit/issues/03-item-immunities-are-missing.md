# The immunities of items are not on the sheet (S)

**Status:** done

**Category:** bug

**Blocked by:** None. Proposed for before release 0.4.0.

**Value:** The sheet shows all defenses that an active item gives.

**Problem:** `processInventory` reads only `resist` of an active item. The data check accepts `immune` and
`conditionImmune` for items, but nothing reads them.

**Reproduce:** Equip an item with `resist: ["fire"]`, `immune: ["poison"]` and `conditionImmune: ["poisoned"]`.

Result: The sheet has the resistance, but no immunity.

**Build:** Add the values of `immune` and `conditionImmune` in the same way as `resist`.

**Accept when:**

- An active item gives its immunities.
- An item that is not equipped, or that needs attunement and does not have it, gives nothing.
- The sheet, the PDF and the Foundry export show the values.

**Start:** `processInventory` (shared/engine/evaluate.js, line 1444). The line numbers are for commit `a77d2c8`.

## Comments

2026-12-25:

- This ticket comes from a review of all of `shared/engine/evaluate.js`.
- The probe used synthetic data and is not in the repository. Nobody checked this with real data yet.
- Done: `processInventory` reads `immune` and `conditionImmune` of an active item in the same way as `resist`.
- The print view now shows immunities. The Foundry export writes `disease` as `diseased`. Tests: `test/unit/item-immunities.test.js`.
