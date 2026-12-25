# A homebrew variant can take the place of an official one in the treasure (XS)

**Status:** done

**Category:** bug

**Blocked by:** None

**Value:** The treasure generator gives the official item when its table names one.

**Problem:** `byFullName` takes each variant whose key ends with the core source. The key uses `inherits.source`. A
homebrew variant with an own `source` and the core source in `inherits` has such a key too. The last entry with the
same full name wins.

**Build:** Use an official variant first. Homebrew counts only when no official one has the name.

**Accept when:**

- With a homebrew variant of the same full name, the generator gives the official item.
- The order of the data does not change the result.
- Without homebrew, the generator gives the same as before.

**Start:** `byFullName` in `shared/engine/loot-generator.js`.

## Comments

2026-12-25:

- This finding comes from reading the code. Reproduce it first.
- This finding comes from the work on `.scratch/homebrew/issues/01-magic-variants-disappear.md`.
- The keys of the variants must stay the same, because characters store them.
- The finding was correct. A homebrew base item with the name of an official one had the same effect, and it now comes second too.
- The real data has no two items with the same full name, so the generator gives the same as before.
