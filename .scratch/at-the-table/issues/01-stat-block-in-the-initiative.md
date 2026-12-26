# The DM opens the stat block of a monster in the initiative (S)

**Status:** ready-for-agent

**Category:** enhancement

**Blocked by:** None

**Value:** The DM reads attacks, traits and saves of a monster without a second page.

**Problem:** A row of the initiative has only the name, the initiative, the armor class and the hit points of a
monster. For all other values, the DM leaves the page or takes a book.

**Build:** The name of a monster in the row is a button that opens its stat block in a dialog. The row already has the
key (`monsterKey`), and `MonsterModal` in `client/src/components/Companions.jsx` already shows a stat block for a key.
Move it to a file of its own if both pages use it.

**Accept when:**

- A click on the name of a monster opens its stat block. Escape closes it, and the focus goes back to the name.
- A monster that the DM entered by hand has no button.
- A monster that is not in the data any more says so in the dialog.
- A player has no such button. The answer to a player still has no `monsterKey`.
- An end-to-end test covers the case, and the dialog is in `test/phone-pages.mjs`.

**Start:** `CombatantRow` in `client/src/pages/Initiative.jsx`, `MonsterModal` in
`client/src/components/Companions.jsx`.

## Comments

2026-12-26:

- The idea comes from a comparison with COMP/CON, the companion app of the game Lancer. Its code has the GPL and this
  repository has the MIT license. Take ideas only, and copy no code, text or picture.
