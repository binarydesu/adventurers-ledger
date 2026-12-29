# The Foundry export loses the XP and the active effects (S)

**Status:** done

**Category:** bug

**Blocked by:** None

**Value:** An export and an import give the same character.

**Problem:**

- `shared/foundry.js:444` always writes 0 XP, and `foundry-import.js` never reads them.
- The import brings the own effects back, but not which ones are on (`foundry-import.js:432`). With an active effect
  of +10 hit points, 44 hit points come back as 34. `foundry-export/08` asks for the same hit points.

**Build:**

- Write and read the XP.
- Put `activeEffects` into the flag of the Ledger.

**Accept when:**

- The test for the way out and back compares the XP, the active effects and the hit points.
- `docs/FOUNDRY.md` is correct.

## Comments

2026-12-28: Done. An actor with 0 XP gives a character that does not count them, because Foundry always has a number.

2026-12-29: The list "What an export leaves out" now names the effects of spells.
