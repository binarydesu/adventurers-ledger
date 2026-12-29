# Load rare pages only when somebody opens them (M)

**Status:** ready-for-agent
**Category:** enhancement
**Blocked by:** None

**Value:** The first start on a phone is faster.

**Problem:** The server edition has one JavaScript file with 1,561 KB, or 484 KB compressed. A player who opens the
sheet also loads the pages of the DM, the PDF code, the Foundry export and the pixel avatar.

## What

- Measure first: the size of the parts, and the time to the first page with a slow phone and a slow network.
- Load these parts with `import()` or `React.lazy`: the PDF and print code, the Foundry export and import, the editor
  for avatars and crests, the pages for the administration, the NPCs and the planner for encounters.
- Show the usual loading state, and an error with "Try again" when a part does not load.
- A page that is open during an update must not fail because the old part is gone.

## Acceptance criteria

- [ ] The first file is at least 30 percent smaller when compressed. The ticket has the sizes before and after.
- [ ] The hosted edition still starts and works without a connection. The list in `scripts/hosted-sw.mjs` has all new
      files.
- [ ] The static edition keeps its files in `js/ledger` with names without a hash. `docs/STATIC.md` and the package of
      the site have the new files.
- [ ] The tests of all three editions pass.

## Notes

If the measurement shows no gain that a user can feel, write the numbers here and set the status to `wontfix`.
