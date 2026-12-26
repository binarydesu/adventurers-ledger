# Print spells and features as cards (M)

**Status:** needs-triage

**Category:** enhancement

**Blocked by:** None

**Value:** A player has the spells as cards on the table.

**Problem:** The print view has the spells and the features as long lists of text.

**Build:** The print view has a choice between "List" and "Cards". The cards have a fixed size, nine on a page, with a
line to cut along. The player chooses which spells and features become cards.

**Accept when:**

- A card has the name, the level, the casting time, the range, the components, the duration and the text.
- A long text goes on to a second card and does not lose its end.
- The cards fit on A4 and on Letter.
- The choice is only for this print and is not stored in the character.

**Open points:**

1. Only spells first, or also features and items? Recommendation: spells first.
2. Is the size of a trading card right (63 x 88 mm)? Long spells then need more than one card.

**Start:** `client/src/pages/Print.jsx`, the print rules in `client/src/styles.css`.

## Comments

2026-12-26:

- The idea comes from a comparison with COMP/CON, the companion app of the game Lancer. Its code has the GPL and this
  repository has the MIT license. Take ideas only, and copy no code, text or picture.
