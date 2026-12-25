# The filled official sheet has no resistances and immunities (S)

**Status:** done

**Category:** enhancement

**Blocked by:** None

**Value:** The player sees resistances and immunities on the official sheet too.

**Problem:** The sheet page, the print view and the PDF of the app show resistances and immunities. The official
character sheet has no field for them, and the app writes them nowhere.

**Open points:** Which field? Proposal: the top of the field for the species traits.

**Build:** Write one line for the resistances and one for the immunities into an existing text field, only when the
character has some.

**Accept when:**

- A character with a resistance and an immunity has both in the filled PDF.
- A character without them looks the same as before.
- The other text in the field stays readable, or the app says that something has no place, as it does for features.
- `npm run test:sheet` passes with the local PDF of the owner.

**Start:** `officialSheetValues` in `shared/sheet-template.js`.

## Comments

2026-12-25:

- This finding comes from the work on `.scratch/evaluate-audit/issues/03-item-immunities-are-missing.md`.
- Done: the lines stand above the species traits, one for the resistances and one for the immunities.
- With the official data, 2 of 162 species with a resistance lose their short descriptions there. The names of the traits stay.
