# More tables find a name that every object has (S)

**Status:** done

**Category:** bug

**Blocked by:** None

**Value:** Homebrew with an unusual name or code shows the correct text.

**Problem:** Ticket 28 protected the tables of the engine. Other tables also use a name from the data as a key. With a
value such as "constructor", they give a function in place of a text.

**Data:** Only homebrew can have such a value.

**Build:** Give these tables `__proto__: null`, as in ticket 28.

**Accept when:**

- No table with a key from the data finds an inherited name.
- A test covers the export, the PDFs and the pages.

**Start:** `dataItem` in `shared/engine/items.js`. `SCHOOLS`, `WEAPON_PROP`, `ARMOR_PROF` and `SIZES` in
`shared/foundry.js`. `SCHOOLS`, `TIME_UNITS` and `SIZES` in `shared/sheet-pdf.js` and `shared/sheet-template.js`. The
tables in `client/src/components/FilterList.jsx` and `client/src/components/Entries.jsx`.

## Comments

2026-12-25:

- This finding comes from the work on the tickets 23, 24 and 26 to 28 of `.scratch/evaluate-audit/`.
- This finding comes from reading the code. Reproduce it first.

2026-12-26:

- Reproduced: each new test failed before the change. The worst result was `spellLevelSchool`, which stopped with an error for a school "constructor". Links of unknown tags went to a page named after the source code of a function.
- `dataItem` has the check since ticket 05 of `.scratch/magic-variants/`.
- More tables than the ticket names have it now: `format.js`, `EntityView.jsx`, `core-values.js`, the sizes of stat blocks, the kinds of `_mod` and the order of the sources.
- A filter showed the value "constructor" as picked, and nobody could pick it. The filter now counts only what the player picked.
- The test reads the pages with Vite, which is a development dependency already. It takes about one second.
