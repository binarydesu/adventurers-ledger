# A class table column with the name "Constructor" becomes a counter (XS)

**Status:** done

**Category:** bug

**Blocked by:** None

**Value:** The sheet shows only real counters.

**Problem:** `buildCounters` reads `RESOURCE_COLUMNS` with the name of a column. The table is a plain object, so it
also finds the names that each object inherits.

**Reproduce:** Call `buildCounters` with a class that has a table column "Constructor" with the value 3.

Result: A counter "Constructor" with the maximum 3 and without a recharge.

**Data:** No official class has such a column. Only homebrew can have this fault.

**Build:** Use a `Map`, or check with `Object.hasOwn`. Look at the other tables in `shared/engine/curated.js` that use
a name from the data as a key.

**Accept when:**

- The example has no counter.
- All columns that work today still work.
- Each other table with a name from the data as a key has the same protection.

**Start:** `RESOURCE_COLUMNS` in `shared/engine/curated.js`, and `buildCounters` in `shared/engine/counters.js`.

## Comments

2026-12-25:

- This finding comes from the work on `.scratch/counters/issues/01-build-the-list.md`.
- Done: the tables have `__proto__: null`. This covers columns, features, class names, skills, sizes, damage types and ability words.
- The names of features and classes had the same fault, with worse results: no number of attacks, and an error for a random character.
