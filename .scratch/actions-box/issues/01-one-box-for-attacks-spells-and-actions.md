# One box for attacks, spells and actions (L)

**Status:** ready-for-agent

**Category:** enhancement

**Blocked by:** None

**Value:** A player sees everything for the turn in one place and does not change the tab for a spell attack.

**Problem:** The tab "Main" has the boxes "Attacks" and "Actions", although an attack is an action. A spell that costs
an action is only on the tab "Spells", also when it is an attack.

**Build:** The box "Actions" has the weapons, the spells and the features in the groups action, bonus action, reaction
and other. All rows have the same columns: name, to-hit value or save, damage, range, and at the end "Cast" or the
uses. The box "Attacks" goes away.

- **Weapons:** All that the box "Attacks" can do stays: ammunition, two-handed and thrown damage, critical hits,
  mastery, the attack of the other hand, the dice of the class, and the details of a weapon. The number of attacks for
  each Attack action stands in the head of the group "Action".
- **Spells:** A spell with an attack roll, a saving throw, damage or healing has a row. The row has the level, a mark
  for concentration, the to-hit value or the save with its DC, and the dice at its lowest level. A cantrip has the
  dice of the character level. The other spells of the group are buttons in the line "More spells", and a click casts
  them.
- **Order:** Cantrips first, then by level, then by name.
- **Dice:** A click on the to-hit value or on the damage of a cantrip rolls. A spell with a level opens "Cast", so
  that no spell goes without its slot.
- **Slots:** The spell slots, the pact slots and the spell points stand above the groups. It is the same counter as on
  the tab "Spells".
- **Standard actions:** The common ones show, and "more" opens the others. "Attack" and "Magic" are not in the list if
  the group has weapons or spells.
- **Hide:** "Edit" can hide a spell and a weapon too, in the same way as a feature. A hidden attack is only hidden
  here.
- **Phone:** The name and the button are on the first line. The to-hit value, the damage and the range are on the
  second.

**Accept when:**

- A caster attacks with a weapon and with a spell on the tab "Main", and each roll has the same values as before.
- A spell with a level never spends a slot without the dialog "Cast".
- The slots on "Main" and on "Spells" are always the same.
- A character without spells has no part "Spells" and no line with slots.
- A wizard of level 20 has a list that stays readable. Spells of the book that are not prepared do not show.
- A spell from an item and a spell that a feature gives are in the list with their own DC and uses.
- The favorites, the wild shape, the read-only view and the print view work as before.
- Nothing scrolls to the side at 320 pixels.
- It works in all editions.

**Start:** `AttacksPanel` in `client/src/pages/Sheet.jsx`, `client/src/components/ActionsPanel.jsx`, `spellActions`
and `actionList` in `shared/engine/actions.js`, `spellRolls` in `shared/engine/casting.js`, the slots in
`client/src/components/SpellsTab.jsx`, and `test/phone-pages.mjs`.

## Comments

2026-12-26:

- The owner saw a picture of the new box and agreed. The decisions are in `../spec.md`.
