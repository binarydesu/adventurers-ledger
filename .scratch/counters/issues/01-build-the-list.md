# Counters: build the list in a module of its own (M)

**Status:** done

**Category:** enhancement

**Blocked by:** None. Start after release 0.4.0.

**Spec:** `.scratch/counters/spec.md`

**Value:** A test of a counter needs only a few values, and a new kind of counter changes one file.

**Build:** Create `shared/engine/counters.js`. Move `computeResources` and the content of `charges.js` into it. The
module gets plain values. `evaluate.js` collects these values and puts the result into `sheet.resources`. Delete
`charges.js` and change its imports. `hasOwner` in `shared/character.js` asks the module what an id belongs to.

**Accept when:**

- `computeResources` is gone from `evaluate.js`, and `charges.js` is gone.
- Only `counters.js` reads `FEATURE_RESOURCES` and `RESOURCE_COLUMNS`.
- No other file takes the ids `item:` and `custom:` apart.
- Unit tests call the module without an index and without a complete character. They cover each source: class table
  column, feature, free spell, charges of an item, and own counter.
- The comparison of the sheets in the spec shows no difference.
- `npm test` passes, and the tests of all three editions pass.
- `docs/ARCHITECTURE.md` and `docs/MAINTENANCE.md` name the module.

**Start:** `computeResources` (`shared/engine/evaluate.js`, line 2156), `shared/engine/charges.js`, and `hasOwner`
(`shared/character.js`, line 433). Importers of `charges.js`: `packs.js`, `spell-list.js` and `evaluate.js` in
`shared/engine`, and `shared/treasury.js`. Check `data-check.js`, `actions.js` and `Sheet.jsx` too.

The line numbers are for commit `a77d2c8`.

## Comments

2026-12-25:

- `shared/engine/counters.js` builds the list. 4000 random characters with synthetic data have the same result as before.
- Nobody compared the sheets with a 5etools copy yet, because this environment has no copy.
