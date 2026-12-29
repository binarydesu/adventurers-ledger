# The backlog and the release map describe an old state (XS)

**Status:** done

**Category:** bug

**Blocked by:** None

**Value:** A reader of the documents finds the code that they name.

**Problem:** `.scratch/foundry-sheet-gaps/analysis.md` names `computeResources` and `charges.js`, which do not exist any
more. `.scratch/release-0-4-0/map.md` says what to do before release 0.4.0. This release is out since 2026-12-25.

**Build:** Correct the names. Update the part "Next" of the map.

**Accept when:**

- No file in `docs/` names `computeResources` or `charges.js`.
- The map says that 0.4.0 is out, and its part "Next" has only open work.
- Tickets with the status `done` stay as they are, because they describe the past.

**Start:** `.scratch/foundry-sheet-gaps/analysis.md`, line 211, and `.scratch/release-0-4-0/map.md`.

## Comments

2026-12-25:

- This finding comes from the work on `.scratch/counters/issues/01-build-the-list.md`.
- The backlog now names `shared/engine/counters.js`. The map says that 0.4.0 is out, and "Next" has only open work.
- The older tickets keep the old names.
