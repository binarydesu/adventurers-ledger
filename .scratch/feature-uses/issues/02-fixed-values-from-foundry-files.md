# Some fixed values of class features are missing on the sheet (M)

**Status:** needs-triage

**Category:** enhancement

**Blocked by:** None. Start after release 0.4.0.

**Value:** The sheet shows resistances, senses and speeds that a class feature always gives.

**Problem:** Some class features give a fixed value only in their text. The sheet does not show it. A comparison on
2026-12-25 with 5etools 2.42.0 found about ten such features. The missing values are resistances, darkvision,
blindsight, and walking or swimming speed.

**Build:** Read these values at run time from the files `foundry-*.json` and `class/foundry.json` of the 5etools copy.
Take only effects that are always on. Ignore effects that need an action or a state, and ignore each value that is
not a plain number or a known word.

**Decide first:**

- Is this source better than more sentences in `shared/engine/text-grants.js`? The files do not cover all
  homebrew. They can also have errors or simplify a rule.
- The files add to the loading time, above all in the hosted edition. Measure this.

**Accept when:**

- Synthetic files with one effect of each kind change the sheet, and an effect that is off changes nothing.
- A 5etools copy without these files works as before.
- A value that the sheet already has does not count twice.
- It works in all three editions.

**Start:** `STATIC_FILES` in `server/data/loader.js`, `server/data/compendium.js`, and `FLAT_EFFECTS` in
`shared/engine/curated.js`.

## Comments
