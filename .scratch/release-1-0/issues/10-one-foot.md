# A range of one foot says "1 feet" (S)

**Status:** ready-for-agent

**Category:** bug

**Blocked by:** None

**Value:** The text is correct English.

**Problem:** A spell with a range of one foot shows "1 feet" in its entry and on the printed sheet. A range of one
mile is correct.

**Build:**

- Both functions use "foot" for the number 1.

**Accept when:**

- The entry and the PDF show "1 foot". The short form stays "1 ft.".
- The official sheet still shortens the range to "1 ft.".

**Start:** `spellRange` in `client/src/lib/format.js` and in `shared/sheet-pdf.js`, `shared/sheet-template.js`.

**Not necessary for 1.0.**
