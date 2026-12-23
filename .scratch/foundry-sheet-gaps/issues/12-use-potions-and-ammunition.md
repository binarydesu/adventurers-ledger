# T12: Use potions and ammunition (M)

**Status:** done

**Category:** enhancement

**Blocked by:** None

**Value:** Healing and ammunition stay correct without a manual change of the quantity.

**Build:** Add "Use" to healing potions. Link a ranged attack to an ammunition entry.

**Accept when:**
- "Use" on a healing potion rolls its dice, adds the hit points and lowers the quantity by one.
- A ranged attack row shows the quantity of the selected ammunition.
- An attack lowers it by one. The player can switch this off.
- At quantity 0, the row shows a warning, and the roll still works.

**Start:** `Sheet.jsx` (`InventoryTab`, `AttacksPanel`), `evaluate.js` (`computeAttacks`),
`shared/engine/scrolls.js` (similar "Use" logic).

**Data:** Partly. 36 base items in `data/items-base.json` have `ammoType`. We could not confirm that each healing
potion has a dice tag.

**Open questions:** Do you want to get back a part of the ammunition after combat?

## Comments

2026-12-23:

- Fixed in `shared/engine/consumables.js`. All healing potions of the 2014 and 2024 DMG have a dice tag.
- Decision: the app does not give ammunition back after combat. The player raises the quantity.
