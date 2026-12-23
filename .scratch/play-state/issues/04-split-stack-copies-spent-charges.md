# A split stack copies the spent charges (S)

**Status:** done

**Category:** bug

**Blocked by:** None

**Value:** A claimed item has the charges that it really has.

**Problem:** A stack of items with charges has one counter. When the whole stack goes into the party treasury, the
entry keeps the number of spent charges. `takeEntry` splits the stack for a claim, and each part gets the full
number.

The practical risk is low. It needs a stack of 2 or more equal items with spent charges.

**Reproduce:** The functions of `shared/treasury.js` with the synthetic fixtures.

1. A character has a stack of 2 "Wand of Test Sparks" with 5 spent charges.
2. The character gives the stack to the party treasury (`takeFromCharacter`).
3. Two characters claim one wand each (`takeEntry` and `creditItem`).

Result: Each of the two wands has 5 spent charges, so the stack had 5 and the parts have 10.

**Build:** A split of a stack does not raise the total of the spent charges.

**Accept when:**

- In the case above, the two wands together have 5 spent charges.
- A claim of the whole stack keeps all spent charges.
- A unit test covers the split.

**Open points:**

1. Which part gets the spent charges? Proposal: the part that stays in the treasury. The gift of a part of a stack
   already works in this way: the charges stay with the character.
2. A stack of 2 wands has one counter with the maximum of one wand. Is this correct, or does each wand need its own
   entry?

**Start:** `shared/treasury.js` (`takeEntry`, line 207, and `takeFromCharacter`, line 338) and
`shared/engine/charges.js` (`itemCharges`). The line numbers are for commit `d05a089`.

**Related:** `02-claimed-item-loses-note.md` changes `creditItem`.

## Comments

2026-12-23:

- This ticket comes from a code review of the commits after `9890d45` up to `d05a089`.
- The probe is not in the repository.
- Done as proposed: the part that stays keeps the spent charges.
- Open: a stack of 2 wands still has one counter with the maximum of one wand.
