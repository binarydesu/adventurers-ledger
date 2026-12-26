# The box for conditions does not offer homebrew conditions (S)

**Status:** done

**Category:** enhancement

**Blocked by:** None

**Value:** The player can mark each condition that the group uses.

**Problem:** `ConditionsPanel` shows only the conditions of the source XPHB (2024 rules) or PHB (2014 rules). A
condition of an allowed homebrew is not in the list.

**Build:** Also offer the conditions of the allowed homebrew sources.

**Accept when:**

- A condition of an allowed homebrew is in the box, with its text.
- A homebrew that the character does not allow gives no condition.
- A condition of the official data is there only once, in the version of the rules of the character.
- The condition stays after a reload, and the DM sees it.
- A stored condition whose homebrew is gone does not stop the sheet, and the player can remove it.

**Start:** `ConditionsPanel` in `client/src/pages/Sheet.jsx`.

## Comments

2026-12-25:

- This finding comes from the work on `.scratch/feature-uses/issues/05-own-resistances.md`.
- Read `docs/UI-CHECKLIST.md` first.

2026-12-26, implementation:

- The sheet and the initiative use `conditionChoices` in `shared/engine/conditions.js`. The sheet has the allowed sources
  of the character or of its party. The initiative has those of the party.
- The conditions of PHB or XPHB always show, also when the list of sources does not have the book. The rules need them.
- A stored condition of the other rules version takes the place of the one with the same name, until the player removes
  it.
- The list of the sources in the data build left out homebrew that has only conditions. It names such a source now.
