# A claimed item can lose its note (S)

**Status:** done

**Category:** bug

**Blocked by:** None

**Value:** A player keeps the note of an item from the party treasury.

**Problem:** A player claims an item from the party treasury, and the character already has a stack of the same item.
`creditItem` then adds the quantity to the stack. It does not look at the notes.

- The note of the claimed item gets lost. The treasury removes its entry, so no copy of the note stays.
- A note of the stack now also covers the claimed item.

The button "Unpack" has another rule: a stack with a note stays alone (`joins` in `shared/engine/packs.js`).

**Reproduce:** A test server with the synthetic fixtures, through the HTTP routes.

1. Character A has one item with a note. Character B has one item of the same kind without a note.
2. A gives the item to the party treasury.
3. B claims it.

Result: B has one stack with the quantity 2 and no note. The treasury has no item.

Second case: Only the item of B has a note. After the claim, B has one stack with the quantity 2 and this note.

An item from a loot drop of the game master uses the same claim. We did not test this case.

**Build:** An item with a note stays alone, and a stack with a note takes no other item.

**Accept when:**

- In both cases under "Reproduce", B has two entries after the claim. Each entry keeps its own note.
- Two items without a note still make one stack.
- The rules for an own name, an own weight, spent charges, bags and spell scrolls work as before.
- A unit test of `creditItem` covers both cases.

**Open points:**

1. Do two items with equal notes make one stack? Proposal: no, the same as with "Unpack".

**Start:** `shared/treasury.js` (`creditItem`), `shared/engine/packs.js` (`joins`) and
`test/unit/own-items.test.js` (the test of "Unpack" states the rule). The names are for commit `d05a089`.

## Comments

2026-12-23:

- Done, with one change to the proposal: two items with the same note still make one stack. No note gets lost, and claims from one stack stay together.
