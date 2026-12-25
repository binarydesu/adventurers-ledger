# Magic variants that copy another variant are empty (S)

**Status:** done

**Category:** bug

**Blocked by:** None

**Value:** The player gets an item with its effects.

**Problem:** The data build resolves `_copy` for other entries, but not for `magicvariant`. Such a variant has only
its name and its source. The player can select it, and the result is the base item without a change.

**Reproduce:** Resolve `all-seeing blade of the guardian|au` with a longsword.

Result: The item has the name "Longsword" and no text.

**Data:** 5 official variants of the source AU.

**Build:** Resolve `_copy` for magic variants in the same way as for items.

**Accept when:**

- The 5 official variants have the texts and the effects of the variant that they copy, with their own changes.
- A copy of an unknown variant gives a note in the data check, as for an item.
- A homebrew variant can copy an official one.
- A copy that names itself does not stop the build.
- The keys of all variants stay the same.

**Start:** The place that reads `magicvariant` in `server/data/compendium.js` (`out.magicvariant = raw.magicvariant`),
and the code that resolves `_copy` there.

## Comments

2026-12-25:

- Checked with a local 5etools copy, version 2.42.0.
- This finding comes from the work on `.scratch/homebrew/issues/01-magic-variants-disappear.md`.
- The build resolves the copies. A copy keeps its own name and source, so its key stays the same.
- The real data has the same 230 keys as before. Only the 5 copies give another item.
