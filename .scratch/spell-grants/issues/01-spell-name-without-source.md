# A granted spell without a source can be missing (S)

**Status:** done

**Category:** bug

**Blocked by:** None

**Value:** A player gets every spell that a species, a subclass or a feat gives.

**Problem:** A granted spell in `additionalSpells` can have a name without a source. The engine then adds the
core book of the ruleset (`PHB` or `XPHB`). It does not check that the data has this spell. If the data does
not have it, `evaluate` gives no warning, and:
- The Spells tab has no row for the spell.
- An expanded spell list does not offer the spell.
- An innate spell with limited uses keeps its counter. The counter name is the text from `additionalSpells`.

A Choice with a fixed list does not have this fault since commit `52891cd`. It takes a spell with the same name.

**Reproduce:** Use the synthetic fixtures. Give the species `testling|tst` the value
`additionalSpells = [{known: {_: ["veil"]}}]`. Build a 2024 character of this species. Call `evaluate` and then
`spellBoxes`. The result has no row. With `"veil|tst"`, the result has the row.

**Build:** Resolve a name without a source to a spell that the data has.

**Accept when:**
- In each case under "Data", a 2024 character gets the spell: as a row, or as an option in a spell Pool.
- If no successor applies, the spell with the same name counts.
- A name with a source works as before.
- A 2014 character gets the same spells as before.
- The counter of an innate spell has the name of a spell that the data has, and it points to that spell.

**Start:** `shared/engine/evaluate.js` (`applyAdditionalSpells`, the branch for a text entry, `fixedListOptions`,
`spellByName`) and `shared/engine/spell-list.js` (`groupByLevel`). For commit `52891cd`, see `evaluate.js`
lines 470 to 474 and `spell-list.js` line 91.

Notes from code reading, without a test:
- `spellByName` takes only spells from allowed sources. A text entry with an existing key does not check the
  source filter.
- For a `known` spell of a class, the engine also counts a missing spell against the number of known spells.
- The counter id contains the spell key. Check what happens to spent uses when the key changes.

**Data:** Measured on 2026-11-30 with one local 5etools copy. The count covers the text entries of 521 entries
with `additionalSpells`. It does not cover homebrew.

| Content | Character | Granted spells that the data does not have |
|---|---|---|
| 2014 | 2014 | 0 of 1820 |
| 2024 | 2024 | 0 of 992 |
| 2014 | 2024 | 5 of 1820 |

All 5 are "Branding Smite". A test with full characters confirmed these three cases:
- Battle Smith (TCE): the prepared spell is missing.
- The Hexblade (XGE): the expanded list does not offer the spell.
- Tiefling (Zariel) (MTF): the row is missing, and the counter stays.

The `PHB` spell has `reprintedAs` with the value `Shining Smite|XPHB`. The data build does not remove this
field from spells (`STRIP_PROPS` in `server/data/compendium.js`).

**Open questions:**
- Which spell does a 2024 character get? Proposal: the successor from `reprintedAs`, else the spell with the
  same name. The other option is always the spell with the same name. We did not look up the 2024 rules on this.
- What must the sheet show if no spell has the name? The measured data has no such case.

## Comments

2026-12-23:

- Done as proposed: the successor from `reprintedAs`, else the spell with the same name.
- The counter uses the key of the spell that the character gets. Spent uses of the missing spell start new.
- If no spell has the name, the sheet shows nothing, as before.
