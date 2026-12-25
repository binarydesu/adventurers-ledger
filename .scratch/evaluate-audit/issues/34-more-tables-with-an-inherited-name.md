# More tables find a name that every object has (S)

**Status:** ready-for-agent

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
