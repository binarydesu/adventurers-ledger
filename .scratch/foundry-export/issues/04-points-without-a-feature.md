# Sorcery points, focus points and ki points are not in the Foundry export (S)

**Status:** done

**Category:** enhancement

**Blocked by:** None

**Value:** A monk or a sorcerer has their points after the import into Foundry.

**Problem:** `placeCounters` gives a counter to the feature with the same name. No feature has the name of these
points, so the counter has no item.

**Data:** In 700 random characters with real data, 111 of 1601 counters had no item. 96 of them were these points.

**Build:** Name the feature for each of these counters in a small table. Use the feature that has the uses in the
Foundry system `dnd5e`.

**Accept when:**

- The points of a sorcerer and of a monk of both rulesets are in the file, with the spent ones.
- An import reads them back.
- A character without this feature gets no wrong entry.
- `docs/FOUNDRY.md` does not name them as missing any more.

**Start:** `namesFeature` in `shared/foundry-uses.js`.

## Comments

2026-12-25:

- This finding comes from the work on ticket 02.
- A small table in `shared/foundry-uses.js` names the features: "Ki", "Monk's Focus" and "Font of Magic". The `dnd5e`
  compendiums have the uses at these features. The tests are in `test/unit/foundry-more.test.js` and
  `test/realdata/foundry-uses.test.js`.
