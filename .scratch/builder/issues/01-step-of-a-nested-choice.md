# The builder can show a nested choice of the DM in the wrong part (XS)

**Status:** done

**Category:** bug

**Blocked by:** None

**Value:** Each choice stands in the part of the builder where it belongs.

**Problem:** `stepOf` and `isExtra` look only one step back. A choice behind a feat from the DM, its option and a
second feat can stand in another part.

**Data:** Only homebrew can have such a chain.

**Build:** Use `rootOf` from `shared/engine/decisions.js`. It finds the first origin.

**Accept when:**

- Such a choice stands in the part "From your DM".
- The other choices stay in their part.

**Start:** `stepOf` and `isExtra` in `client/src/pages/Builder.jsx`.

## Comments

2026-12-25:

- This finding comes from the work on the tickets 23, 24 and 26 to 28 of `.scratch/evaluate-audit/`.
- This finding comes from reading the code. Reproduce it first.

2026-12-26:

- Reproduced with invented data: a choice behind an option from the DM and two feats stood in the step "Class", and the feat choice in the middle stood above the part "From your DM".
- A choice behind two feats of a species, a background or an option of the class stood in the step "Class" too. It now stands where a choice behind one feat stands.
- `stepOf` and `isExtra` are in `client/src/lib/builder-steps.js` now, so a unit test can read them. A Pool that an option from the DM opens stays with the other Pools.
