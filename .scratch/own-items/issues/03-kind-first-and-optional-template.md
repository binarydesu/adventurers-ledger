# The kind first, and an optional template

**Status:** done
**Category:** enhancement
**Blocked by:** 02

## What

The form for an own item asks for an item of the data first ("Made from"). A player who has an idea of their own must look
for a base item, and cannot say what a wand or a ring is.

## Acceptance criteria

- [x] The dialog asks first what the item is, and shows only the fields of this kind.
- [x] An own weapon has its own damage, properties, range, training and ammunition. No template is necessary.
- [x] An own armor or shield has its own armor class. An own potion can heal, and the button "Drink" rolls for it.
- [x] A search offers an item of the data as a template. It fills the fields, and the user can change or remove it.
- [x] An item from before this change still works, and its dialog shows the values of its base item.
- [x] The kind goes into the treasury, the loot drops and the Foundry export, and comes back with an import.
