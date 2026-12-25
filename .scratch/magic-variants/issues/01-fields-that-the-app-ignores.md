# Some fields of a magic variant have no effect (S)

**Status:** done

**Category:** bug

**Blocked by:** None

**Value:** A magic item has the correct name, weight, value and properties.

**Problem:** `resolveItem` puts the fields of `inherits` on the base item. It does not know the fields that change a
value of the base item: `propertyAdd`, `propertyRemove`, `nameRemove`, `weightMult`, `weightExpression`, `valueMult`
and `valueExpression`.

**Reproduce:** Resolve the variant "Barding" with the base item `plate armor|phb`.

Result: "Plate Armor Barding" with the weight and the value of the armor. Its variant has `weightMult: 2`, `valueMult:
4` and `nameRemove`.

**Data:** 4 official variants have such a field: "Barding", and 3 with `propertyAdd`.

**Build:** Apply these fields. Look at the 5etools source for their exact meaning.

**Accept when:**

- The barding has two times the weight and four times the value of the armor, and its name has no "Armor".
- A variant with `propertyAdd` has the new property beside the old ones.
- A variant without these fields gives the same item as before. Compare all variants with a base item.
- A wrong type or a wrong expression in homebrew does not stop the sheet. An expression never runs as code.
- The treasure generator uses the same name for the item.

**Start:** `dataItem` in `shared/engine/items.js`, and `byFullName` in `shared/engine/loot-generator.js`.

## Comments

2026-12-25:

- Checked with a local 5etools copy, version 2.42.0.
- This finding comes from the work on `.scratch/homebrew/issues/01-magic-variants-disappear.md`.
- `shared/engine/item-formula.js` reads a formula with numbers, `weight`, `value` and + - * /. It reads no other formula, and the data check then gives a note.
- Two more official variants have a `valueExpression`. Their value is now correct too.
