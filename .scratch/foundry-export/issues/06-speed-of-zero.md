# A walking speed of 0 becomes 30 in the Foundry export (XS)

**Status:** done

**Category:** bug

**Blocked by:** None

**Value:** A character that cannot walk also cannot walk in Foundry.

**Problem:** The export leaves out each speed of 0. The item of the species gets a walking speed of 30 when the sheet
has 0.

**Reproduce:** Read the code of the export for a sheet with `speed: {walk: 0, fly: 40}`.

Result: `system.attributes.movement` has no `walk`, and `movement.walk` of the species item is 30.

**Build:** Write 0 for the walking speed of the actor and of the species item. Use 30 only when the sheet has no
number.

**Accept when:**

- The example has 0 in both places.
- Other speeds of 0 stay out of the file.
- A character with a walking speed has the same file as before.

**Start:** The two places with `movement` in `shared/foundry.js`.

## Comments

2026-12-25:

- This finding comes from the work on `.scratch/printed-sheet/issues/01-first-speed-is-not-walking.md`.
- The export writes 0 in both places. The species item has 30 only when the sheet has no number. The tests are in
  `test/unit/foundry-more.test.js`.
