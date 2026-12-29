# Own items with rules

**Goal:** A player or the DM makes a magic item or an own weapon in the app, without a homebrew file. The item changes the
values of the character like an item of the data.

An own item had only a name, a text and a weight. For a magic weapon of the DM, the player had to add the numbers by hand
on the tab "Modifiers".

## Decisions (2026-12-29)

- The dialog for an own item has the part "Magic". It is closed until the user opens it.
- The first question is what the item is: a melee weapon, a ranged weapon, an armor, a shield, a ring, a wand, a rod, a
  staff, a wondrous item, a potion, a scroll, ammunition, or another item. The dialog then has the fields of this kind.
- A template is optional. It is an item of the data. It fills the form, and the form has the last word. The item keeps
  from it only what the form does not have: the text, the spells, the mastery and the proficiency by name. This replaces
  the field "Made from" of the first version.
- The rules of an item: bonus to attack and damage, extra damage, armor class, saving throws, spell attacks, spell save
  DC, ability scores as a bonus or as a fixed score, resistances, attunement, charges and when they come back.
- The rules count while the item is equipped, and attuned if it needs attunement.
- The engine turns the rules into the fields that an item of the data has. So all calculations have one way.
- Extra damage has a roll of its own, because it has a damage type of its own.
- The DM uses the same dialog in the treasury and in the loot drops. The rules go with the item into both directions.
- The search of the DM also has the magic forms of common items.

## Order

1. `01-own-items-with-rules.md`
2. `02-own-items-of-the-dm.md`
3. `03-kind-first-and-optional-template.md`
