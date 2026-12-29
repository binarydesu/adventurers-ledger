# Copies and unused code in the rules engine (M)

**Status:** done

**Category:** enhancement

**Blocked by:** None

**Value:** A rule changes in one place.

**Problem:**

- `evaluate.js:246` (`reprinted`) and the end of `backgroundFits` (`:3161`).
- The proficiencies in `applyStartingProficiencies` (`:1390`) and `applyMulticlass` (`:1402`).
- `PLAIN_PART` in `actions.js:58` and `text-uses.js:69`. Only the second one knows "number of uses".
- `asksFor` and `isEmpty` in `plan.js:12` and `decisions.js:11`, `:171`.
- The list of the conditions in `text-grants.js:11`, `data-check.js:35` and `npc.js:26`.
- The damage types in `text-grants.js:9` and `casting.js:121`, beside `shared/util.js:46`.
- `innateResources` (`evaluate.js:142`) has no use. Two comments above `EXTRA_LIMIT` belong to other code.

**Build:**

- One place for each. Delete the unused function, and move the comments.

**Accept when:**

- All unit tests and the tests with real data give the same results as before.

## Comments

2026-12-28: Each rule has one place now. All 124 tests with real data and all unit tests pass.
