# Load rare pages only when somebody opens them (M)

**Status:** done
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

- [x] The first file is at least 30 percent smaller when compressed. The ticket has the sizes before and after.
- [x] The hosted edition still starts and works without a connection. The list in `scripts/hosted-sw.mjs` has all new
      files.
- [x] The static edition keeps its files in `js/ledger` with names without a hash. It stays one file, see "Result".
- [x] The tests of all three editions pass.

## Notes

If the measurement shows no gain that a user can feel, write the numbers here and set the status to `wontfix`.

## Result

Sizes of the first file, compressed with `gzip -9`:

| Edition | Before | After | Difference |
|---|---|---|---|
| Server | 482.6 KB | 332.1 KB | -31 percent |
| Hosted | 544.0 KB | 401.0 KB | -26 percent |

The hosted edition has the API of the server in its first file, so its part is smaller.

Time to the first page of the hosted edition, median of 5 starts with 1.6 Mbit/s, 150 ms and a processor that is 4
times slower: 3.6 s before and 3.2 s after. The roster of the demo: 5.6 s before and 4.9 s after.

The static edition stays one file. Its names have no hash, so a browser could mix the parts of two versions. The page of
a 5etools site loads many files of the site too, so the gain is small there.
