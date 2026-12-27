# The range of a spell says "1 miles" (S)

**Status:** done

**Category:** bug

**Blocked by:** None

**Value:** The text is right.

**Problem:** The list of spells writes "1 miles" for a range of one mile.

**Build:** One mile is "1 mile".

**Accept when:**

- The list, the card and the full entry write the same range.

**Start:** `spellRange` in `client/src/components/FilterList.jsx`.

## Comments

2026-12-26:

- This finding comes from the work on the NPCs and on the tools for the table.

2026-12-27:

- A test in `test/unit/spell-range.test.js` showed the error first. "1 miles" was in the full entry, on the spell card and
  in the PDFs. The lists of the app wrote "1 mi." already.
- Decision: The lists keep the short form "1 mi.", as they write "ft." for feet.
