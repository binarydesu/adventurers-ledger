# Counters stay after the removal of an item or a resource (S)

**Status:** done

**Category:** bug

**Blocked by:** None

**Value:** A player can save the character also after a long campaign.

**Problem:** The play state stores the spent uses in `state.resourcesUsed`. The key of an item is `item:<entry id>`.
The key of an own resource is `custom:<id>`. The sheet removes the item or the resource, but not its counter.

`validateState` accepts at most 200 counters. Above this limit, the server refuses the save with
`too many resources (state.resourcesUsed)`.

The gift of an item to the party treasury does remove the counter (`shared/treasury.js`, line 351). So two ways to
remove an item do not agree.

The practical risk is low. A character needs about 200 counters for this limit.

**Reproduce:** A test server with the synthetic fixtures, through the HTTP routes.

1. A character has an item with charges and an own resource.
2. Spend uses of both (`PATCH` of the state).
3. Remove both, as the sheet does (`PUT`).

Result: The character has no item and no own resource, but `resourcesUsed` still has both counters.

A state with 201 counters gets status 400. This test used invented keys to reach the limit.

**Build:** Each removal of an item or of an own resource also removes its counter.

**Accept when:**

- After the removal of an item with spent charges, `resourcesUsed` has no counter for this entry.
- The same is true for an own resource.
- A stack that only gets smaller keeps its counter.
- A test covers the removal of an item and of an own resource.

**Open points:**

1. Must the app also remove old counters? Proposal: yes, for `item:` and `custom:` keys without a matching entry.
2. Which other ways remove an entry with a counter? `removeEntries` also runs in `shared/engine/equipment.js`
   (line 107), `packs.js` (line 62), `scrolls.js` (line 158) and `shop.js` (line 101). We did not test these ways.

**Start:** `client/src/pages/Sheet.jsx` (line 355 removes an item, line 459 removes an own resource),
`shared/engine/bags.js` (`removeEntries`), `shared/engine/charges.js` (`chargeId`) and `shared/character.js`
(`validateState`, line 379). The line numbers are for commit `d05a089`.

## Comments

2026-12-23:

- Done together with ticket 01. The cleanup looks at the whole document, so it covers each way that removes an entry.
