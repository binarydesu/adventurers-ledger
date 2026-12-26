# Print spells as cards (M)

**Status:** ready-for-agent

**Category:** enhancement

**Blocked by:** None

**Value:** A player has the spells as cards on the table.

**Problem:** The print view has the spells as long lists of text.

**Build:** The print view has a choice between "Sheet" and "Spell cards". The cards have the size of a trading card
(63 x 88 mm), nine on a page, with thin lines to cut along. The player chooses the spells. At the start, all prepared
spells and all spells that are always ready are chosen.

**Accept when:**

- A card has the name, the level and school, the casting time, the range, the components, the duration and the text,
  and says if the spell is a ritual or needs concentration.
- A long text goes on to a second card with "2/2" beside the name. No text gets lost or smaller than 6.5 pt.
- The cards fit on A4 and on Letter, in portrait. A page break never cuts a card.
- The player can add spells of the spellbook and take single spells away. The page says how many cards and pages this
  gives.
- The print is black on white without large areas of color, also in the night mode.
- The choice is only for this print and is not stored in the character.
- A character without spells does not see the choice.
- A spell with a table or a list is readable on the card.

**Notes:**

- The core books have 84 of 391 (2024) and 110 of 361 (2014) spells with more than 900 characters, and the longest has
  about 3700. This needs up to five cards.
- Only spells become cards. Features and items can come later.

**Start:** `client/src/pages/Print.jsx`, the print rules in `client/src/styles.css`, `sheetSpells` in
`shared/engine/spell-list.js`.

## Comments

2026-12-26:

- The idea comes from a comparison with COMP/CON, the companion app of the game Lancer. Its code has the GPL and this
  repository has the MIT license. Take ideas only, and copy no code, text or picture.
- The owner decided the open points.
