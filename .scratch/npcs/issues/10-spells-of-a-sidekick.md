# Spells of a sidekick (M)

**Status:** ready-for-agent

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
