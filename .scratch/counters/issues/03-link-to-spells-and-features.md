# Counters: spells and features find their counter in one way (M)

**Status:** done

**Category:** enhancement

**Blocked by:** `02-spend-and-give-back.md`

**Spec:** `.scratch/counters/spec.md`

**Value:** A cast and an action always use the correct counter.

**Problem:** `casting.js` and `actions.js` build the id of the counter for a free spell again. Three places search by
name, and each one does it in another way: points for a spell in `casting.js`, features in `actions.js`, and Wild Shape
in `Companions.jsx`.

**Build:** The engine writes the id of the counter to the granted spell. The spell row then says which counter pays and
how much, in the same form as for the charges of an item. Put the search by name into `counters.js`. `actions.js` still
reads the text of a feature to find out what it spends.

**Accept when:**

- Only `counters.js` builds the id of a counter.
- `castChoices` and `rowResources` get the counter of a free spell from the row.
- Points for a spell, features and Wild Shape use the same search. It knows that "Rages" is the counter of Rage.
- A free use without a counter still offers "dice only".
- The comparison of the sheets in the spec shows no difference, apart from the new ids at the spells.
- `npm test` passes, and the tests of all three editions pass.

**Start:** `grantedRows` (`shared/engine/spell-list.js`, line 127), `castChoices` (`shared/engine/casting.js`, line 63),
`spellResources` and `rowResources` (`shared/engine/actions.js`, line 214), and `Companions.jsx` (line 329).

The line numbers are for commit `a77d2c8`.

## Comments

2026-12-25:

- A granted spell with a free use has `counterId`, and its row has `freeUses`. The sheets of random characters have no
  other difference, with synthetic data and with a 5etools copy. All casts and action rows use the same counters.
- `countersNamed` is the search by name. When no name fits, a spell can still name a part, such as "Ki" for "Ki Points".
- The charges of an item never pay for the points of a spell, and an item with free uses never spends another counter.
