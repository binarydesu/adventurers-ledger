# The print view hides a walking speed of 0 (XS)

**Status:** done

**Category:** bug

**Blocked by:** None

**Value:** The player sees that the character cannot walk.

**Problem:** The print view leaves out each speed of 0. With walking 0 and flying 40, it shows only flying. With only
walking 0, the line is empty.

**Reproduce:** Open the print view of a character with `speed: {walk: 0}`.

Result: The text after "Speed" is empty.

**Build:** Always show the walking speed, also 0, as the PDF does.

**Accept when:**

- Walking 0 and flying 40 show both.
- Only walking 0 shows 0.
- A character with a walking speed looks the same as before.

**Start:** `client/src/pages/Print.jsx`, the line with `s.speed`.

## Comments

2026-12-25:

- This finding comes from the work on `.scratch/printed-sheet/issues/01-first-speed-is-not-walking.md`.
- Read `docs/UI-CHECKLIST.md` first.
- Done: the text comes from `sheetSpeedText` in `client/src/lib/speed.js`, which has a unit test.
