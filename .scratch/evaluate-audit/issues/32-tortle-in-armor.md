# A tortle in armor has the wrong armor class (S)

**Status:** ready-for-agent

**Category:** bug

**Blocked by:** None

**Value:** A species that has no use of armor has the armor class of its shell.

**Problem:** The text of the tortle says that armor gives no benefit (`TTP`) or that the character cannot wear it
(`MPMM`). The sheet uses the worn armor.

**Reproduce:** Give a tortle with Dexterity 14 leather armor, then plate armor.

Result: The armor class is 13, then 18. Correct is 17.

**Data:** Yes. Checked with a local 5etools copy, version 2.42.0.

**Build:** Read both sentences. For `TTP`, the shell counts beside worn armor, and the armor does not count. For
`MPMM`, show a warning too.

**Accept when:**

- A `tortle|ttp` with leather armor and with plate armor has an armor class of 17.
- A `tortle|mpmm` with worn armor has an armor class of 17 and a warning.
- A shield counts for both.
- Other species with natural armor stay as they are.

**Start:** `computeAc` and `OVER_ARMOR` in `shared/engine/evaluate.js`.

## Comments

2026-12-25:

- This finding comes from the work on the tickets 23, 24 and 26 to 28 of `.scratch/evaluate-audit/`.
