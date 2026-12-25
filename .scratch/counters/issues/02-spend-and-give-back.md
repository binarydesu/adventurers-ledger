# Counters: one place for spent uses (M)

**Status:** done

**Category:** enhancement

**Blocked by:** `01-build-the-list.md`

**Spec:** `.scratch/counters/spec.md`

**Value:** Each part of the app shows the same number of uses that are left.

**Problem:** The calculation "maximum minus spent" and the change of `resourcesUsed` are in `rest.js`, `casting.js` and
several places of the client. Each place handles too many spent uses itself.

**Build:** Put the four steps into `counters.js`: say how many uses are left, set the spent uses, spend some, and give
uses back after a rest or with a new day. `rest.js` still leads the rest. The rolled charges of a new day (`dayRolls`)
belong to the module too.

**Accept when:**

- `rest.js`, `casting.js`, `Sheet.jsx`, `ActionsPanel.jsx`, `FavoritesPanel.jsx`, `Companions.jsx`, `RestDialog.jsx` and
  `client/src/lib/character.js` do not calculate or write spent uses of counters themselves.
- `shared/treasury.js` still moves the spent charges with their item.
- With 5 of 3 uses spent, 0 are left, and the stored value stays 5. After the next change of the counter, the stored
  value is not above 3.
- A counter without a limit is never spent.
- Unit tests cover the recharge kinds short, short1, long, day and none, and a fixed and a rolled amount.
- The comparison of the sheets in the spec shows no difference. `test/unit/rest.test.js` passes without a change of
  its expected values.
- `npm test` passes, and the tests of all three editions pass.

**Start:** `shared/engine/rest.js` (lines 16 to 61 and 113), `shared/engine/casting.js` (lines 34, 48 and 105) and the
client files above.

The line numbers are for commit `a77d2c8`.

## Comments

2026-12-25:

- `counters.js` reads and changes all spent uses. `packs.js` and `treasury.js` ask it for the spent charges of an item.
- The sheets, rests, new days, casts and moved items of random characters are the same as before. This is true for
  synthetic data and for a 5etools copy, also with more spent than the maximum.
