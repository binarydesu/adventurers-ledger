# The builder can show a nested choice of the DM in the wrong part (XS)

**Status:** ready-for-agent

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
