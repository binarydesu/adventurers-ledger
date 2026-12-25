# Magic variants of a homebrew can disappear (S)

**Status:** done

**Category:** bug

**Blocked by:** None

**Value:** The DM finds all magic weapons and armor of a homebrew.

**Problem:** A magic variant such as "+1 Weapon" normally has its source in `inherits.source`. For homebrew, `buildCompendium`
keeps only entries with their own `source` field. It drops all other variants, and no warning says so.

**Reproduce:** Build the data with a homebrew that has two entries in `magicvariant`: one with the source only in
`inherits.source`, and one that also has the field `source`.

Result: Only the second one is in the data. The list of warnings is empty.

**Data:** In 5etools 2.42.0, 225 of the 230 official variants have the source only in `inherits.source`.

**Build:** Take `inherits.source` as the source of a magic variant when it has no field `source`.

**Accept when:**

- Both variants of the example are in the data, and the player can add them.
- A variant whose source does not belong to the homebrew stays out, as for other entries.
- The collision check with official sources still works.
- The blocklist and the allowed sources of a character use the same source.
- It works in all three editions.

**Start:** `push(prop, list.filter(...))` in `server/data/compendium.js`, and `magicvariants` in `shared/engine/data-index.js`. The
index already reads `inherits.source`.

## Comments

2026-12-25:

- This finding comes from the work on ticket `.scratch/evaluate-audit/issues/03-item-immunities-are-missing.md`.
- The check of an upload dropped these variants too, so the stored files do not have them. Upload such a file again.
- `sourceOf` in `shared/engine/data-index.js` gives the source. A block of a source now also hides its magic variants.
