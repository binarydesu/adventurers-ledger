# Some fixed values of class features are missing on the sheet (M)

**Status:** done

**Category:** enhancement

**Blocked by:** None. Start after release 0.4.0.

**Value:** The sheet shows resistances, senses and speeds that a class feature always gives.

**Problem:** Some class features give a fixed value only in their text. The sheet does not show it. A comparison on
2026-12-25 with 5etools 2.42.0 found about ten such features. The missing values are resistances, darkvision,
blindsight, and walking or swimming speed.

**Decision of the owner, 2026-12-25:** The values come from the rules text of the feature. The app does not read the
Foundry files. So the loading time stays the same, and homebrew works too.

**Build:** Read these values with fixed sentence forms, as `shared/engine/text-grants.js` does for optional features.
Take only values that are always on. A sentence with a condition, a time, an action or a choice gives nothing. A
sentence of another form gives nothing too: a missing value is better than a wrong one.

**Decide first:** Nothing is open.

**Accept when:**

- Synthetic features with one sentence of each kind change the sheet, and a sentence with a condition changes nothing.
- A test with real data compares the values with the always-on effects of the Foundry files.
- A value that the sheet already has does not count twice.
- It works in all three editions.

**Start:** `shared/engine/text-grants.js`, `gainFeature` in `shared/engine/evaluate.js`, and `FLAT_EFFECTS` in
`shared/engine/curated.js`.

## Comments

2026-12-25:

- `fixedValues` in `shared/engine/text-grants.js` reads the values. 45 of 2254 official features have such a sentence. A
  person or an agent must check new hits by hand after a change of the sentence forms.
- The sheet does not show a resistance with a limit, such as "from nonmagical attacks", or a speed with a condition.
