# An NPC gets a sidekick class and levels (L)

**Status:** ready-for-agent

**Category:** enhancement

**Blocked by:** `03-attacks-with-fields.md`, `04-empty-form.md`

**Spec:** `.scratch/npcs/spec.md`

**Build:** The form of an NPC has a button "Make it a sidekick". The DM chooses a sidekick class of the data and a
level. The app suggests the average level of the party. A dialog goes through the levels, asks for the choices, and
shows old and new values. The same dialog gives a sidekick its next level.

**Accept when:**

- The hit points rise with each level by the hit die of the stat block and Constitution, at least by 1. The DM takes
  the average or types a roll.
- The proficiency bonus follows the level. When it rises, the attack bonuses and the save DCs rise too, also in
  attacks with fields.
- The DM chooses the save, the skills and the other options of a feature. An ability score cannot go above 20, and an
  attack that uses the score changes with it.
- The features of the class are in the stat block with the text of the data.
- A start at level 10 gives the same values as ten single steps with the same choices.
- The DM can take the last level back.
- With a challenge rating above 1/2, the app warns. The DM can go on.
- Without a sidekick class in the data, the button is not there.
- The sidekick keeps its values when the source of the class is not in the data any more. The app then says that no
  new level is possible.

**Notes:**

- The classes have no hit die of their own. The die is the one of the stat block.
- An attack can use Strength or Dexterity. When it is not clear which one, the app asks.
- An attack in free text does not change. The dialog lists it, as in ticket 08.

**Start:** the form from ticket 04, `shared/engine/data-index.js` (classes with `isSidekick`),
`shared/engine/randomize.js` (`availableOptions` leaves them out of the builder, and this stays so).
