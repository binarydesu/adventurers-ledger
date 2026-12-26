# A magic variant has the price of the plain item (S)

**Status:** done

**Category:** bug

**Blocked by:** None

**Value:** The app shows no price for a magic item when the data has none.

**Problem:** A magic variant takes `value` from the base item. 5etools removes this value. The view of the item and
the Foundry export show the price of the plain item.

**Reproduce:** Open the details of a +1 arrow.

Result: The view shows a value of 5 cp.

**Data:** All variants with a priced base item and no value of their own. Checked with a local 5etools copy, version
2.42.0.

**Build:** Remove the value of the base item when the variant makes a magic item and has no value of its own. Look at
each place that uses the value first, for example the treasury and the sale of items.

**Accept when:**

- A +1 weapon has no price in the view of the item and in the Foundry export.
- A variant with its own value, factor or formula keeps the result.
- A variant that is not magic, such as a silvered or adamantine weapon, has the correct price.
- No place in the app shows "NaN" or an empty price.

**Start:** `dataItem` in `shared/engine/items.js`, `entityFacts` in `client/src/components/EntityView.jsx`, `price` in
`shared/foundry.js`.

## Comments

2026-12-25:

- This finding comes from the work on the tickets of `.scratch/magic-variants/`.

2026-12-26:

- The item has a price only when the variant gives one, by a value, a factor or a formula. 5etools does the same (`js/render.js`). This also counts for a variant that is not magic: adamantine and silvered weapons and barding have a formula. Silvered and adamantine ammunition has no price in the data, and the price of plain ammunition is wrong for it, so it shows none.
- The same fault was in magic items that name a base item, such as the Horn of Blasting: 27 items had the price of the plain instrument. They are correct now.
- The shop sells only plain items, and the treasury has no prices, so nothing else uses the value. Foundry has 0 for an item without a price.
