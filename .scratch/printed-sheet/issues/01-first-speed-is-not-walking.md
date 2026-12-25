# The PDF can show another speed as the walking speed (S)

**Status:** done

**Category:** bug

**Blocked by:** None

**Value:** The large number in the box is always the walking speed.

**Problem:** The PDF leaves out each speed of 0 and shows the first one that remains in the large field. With walking 0 and
flying 40, the large field has 40, without a word that this is flying.

**Reproduce:** Make the PDF for a character with `speed: {walk: 0, fly: 40}`.

Result: The box "Speed" shows 40.

**Build:** The large field always shows the walking speed, also 0. The other speeds stand below with their names.

**Accept when:**

- The example shows 0, and flying 40 below.
- A character with only a walking speed looks the same as before.

**Start:** `shared/sheet-pdf.js`, the lines with `speeds`.

## Comments

2026-12-25:

- This finding comes from the work on ticket `.scratch/evaluate-audit/issues/06-items-that-set-a-speed.md`, by reading the
  code. Reproduce it first.
- Reproduced, also with a flying speed that stands first in the list.
- Done: the large field reads only the walking speed. A character that cannot move shows 0, and not a dash.
