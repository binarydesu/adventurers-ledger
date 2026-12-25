# Spent free uses can move to another origin of the same spell (S)

**Status:** needs-triage

**Category:** bug

**Blocked by:** None

**Value:** A new feat does not change how many free uses of a spell are left.

**Problem:** The first origin of a spell keeps the short id of the counter. When the character gets a new origin that
the engine reads before the old one, the new origin takes the short id. The spent uses then belong to the new origin
until the next rest.

**Open points:** A change of the ids loses spent uses of all characters once. The fault needs two origins of one
spell, a level change and spent uses at the same time, and a rest repairs it. Proposal: only describe it in the ADR.

**Build:** Decide first.

**Accept when:**

- The owner decides between a change and a sentence in ADR 0003.
- If it stays, `docs/adr/0003-ids-of-counters.md` describes this case.

**Start:** `freeUseGroups` in `shared/engine/counters.js`, and `docs/adr/0003-ids-of-counters.md`.

## Comments

2026-12-25:

- This finding comes from the work on `.scratch/evaluate-audit/issues/09-free-uses-of-granted-spells.md`.
