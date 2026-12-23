# T15: Inventory comfort and attunement limit (M)

**Status:** done

**Category:** enhancement

**Blocked by:** None

**Value:** A player finds items, pays money with correct change and sees the correct attunement limit.

**Build:** Three small parts that can ship separately: inventory search, "Pay" for coins, and a class rule for
attunement. The attunement rule is done. It reads the number from the text of a feature.

**Accept when:**
- A search shows matching items, also in closed bags, and names the bag.
- A payment of 5 sp from 1 gp leaves 5 sp.
- A payment above the owned total changes nothing and says why.
- An Artificer of level 10, 14 or 18 has an attunement limit of 4, 5 or 6.

**Start:** `Sheet.jsx` (`InventoryTab`), `client/src/components/Coins.jsx` (`MoneyPanel`),
`shared/engine/shop.js`, `evaluate.js` (lines 1122 and 1450).

**Data:** The TCE and EFA Artificer features give the limits 4, 5 and 6 as text. We saw no field for the number.
So this needs a curated rule.

**Open questions:** Must "Convert all coins" be part of this ticket?

## Comments

2026-11-30: The attunement limit is done. The inventory search and "Pay" for coins are open. The last line of "Accept when" belongs to the done part.

2026-12-23:

- Fixed. The search is in `InventoryTab`, and "Pay" uses `pay` of `shop.js`.
- Decision: "Convert all coins" is not part of this ticket.
