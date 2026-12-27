# Spells of a sidekick (M)

**Status:** done

**Category:** enhancement

**Blocked by:** `05-spells-in-texts.md`, `09-sidekick-class-and-levels.md`

**Spec:** `.scratch/npcs/spec.md`

**Build:** A sidekick with a class that casts spells has a list of its spells in the form. The app says how many
cantrips and spells its level allows, and offers the spells of the list of its role. The stat block shows the spells
with the slots, the save DC and the attack bonus.

**Accept when:**

- The numbers of cantrips, spells and slots come from the data of the class.
- The choice has only spells of the role and of a level with slots. The DM can add another spell on purpose.
- The app says when spells are missing or too many, and does not stop the DM.
- The save DC and the attack bonus follow the ability of the role.
- A spell opens from the stat block.

**Notes:**

- The role is a table in the text of a feature. When the app cannot read it, it offers all spells and says so.

**Start:** `shared/engine/casting.js`, the spell picker of the builder, `spellcastingTraits` in
`server/data/monster-stat.js`.

## Comments

2026-12-26:

- Done. A level of a sidekick also has `cast: {cantrips, spells, slots}` and, where the DM chooses it, `role: {name, ability,
  classes, title}`. An empty `classes` means all spells. `sidekick.spells` is the list: `[{name, source, level}]`.
- A step back keeps the list of the spells. The app then says that there are too many.
- The stat block has the spells in the place of the text of the feature that says how to choose them. Without a role, this
  text stays. The save DC and the attack bonus are not stored. They follow the proficiency bonus and the ability. A bonus to
  all attack rolls counts for the spell attacks too.
- A level with slots and without a spell is in the stat block too, because a spell of a lower level can use the slot. This
  also counts for monsters of the data.
- When the app cannot read the table of the roles, the DM chooses the ability, and the choice has the spells of all classes
  up to the highest level with slots.
- A copied monster can already have its own spellcasting trait. The dialog says so, and the DM decides. The app does not
  remove it.
- A spell whose book is gone stays in the list with its name.

2026-12-27:

- A new role brings the spells that the text of the class recommends for it, as many as the level allows. The app reads the
  links in the list item with the name of the role. The print fits the rules version of the NPC. The form offers the
  recommended spells again while the list has room for them. The dialog names them before the DM applies the level.
- The choice stops at the numbers of the level. With "Show all spells and ignore the limits", the DM can add more on purpose.
