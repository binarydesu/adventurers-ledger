# An NPC gets a sidekick class and levels (L)

**Status:** done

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

## Comments

2026-12-26:

- Done. An NPC has the field `sidekick`: null, or `{class: {key, name}, levels: [level, ...], parties: [{id}]}`. The number of
  levels is the level. A level has only what it has changed: `{hp, scores, saves, skills, expertise, attack, ac, features}`. `hp` is the
  roll of the hit die, and null is the average. `parseNpc` checks it. The rules are in `shared/sidekick.js`, and
  `shared/sidekick-data.js` has what works without the game data.
- The fields of the NPC have the values of its level. A level adds differences, and "Take the level back" subtracts the same
  ones. A value that the DM changed in the meantime keeps this change.
- The proficiency bonus is in `computedValue`, as planned in ticket 04. The hit points come from the own hit dice and the roll of
  each level. A new Constitution modifier counts for all hit dice.
- The data has the choices only as sentences. The app reads saves, skills, expertise, ability scores, one option of a list and
  a school of magic, and the fixed bonuses to all attack rolls and to the armor class. Tools stay in the text of the feature.
- An attack stores the score that it uses (`attack.ability`, or "none"), so the app asks at most once. It asks only when the
  modifier of a possible score changes.
- A save DC with its tag follows the proficiency bonus, also in the text of a trait. It does not follow a score, because the
  app does not know which one. A text with an attack in free text does not change at all. The dialog lists all texts with numbers when
  the proficiency bonus or a modifier changes.
- A missing choice does not stop the DM. The dialog says how many are missing. A wrong roll does.
- An overwritten value does not change, and the dialog says so. Overwritten hit points are the exception: they rise too.
- The line that only names the level of a feature is not in the stat block. A text that says what a creature needs for the class is
  in the dialog. A feature that comes more than once is in the stat block once.
