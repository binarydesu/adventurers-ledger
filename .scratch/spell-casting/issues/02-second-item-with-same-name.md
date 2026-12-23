# Only the first of two equal items pays for a spell (S)

**Status:** done

**Category:** bug

**Blocked by:** None

**Value:** A player with two equal wands can use the charges of both.

**Problem:** `castChoices` finds the charges of an item by its name. Two items with the same name share one row on
the Spells tab, and only the first item pays. When the first item is empty, the dialog offers only the dice. The
full second item stays unused.

The action list uses the same search (`spellResources`), so it shows only the counter of the first item.

**Reproduce:** Use the synthetic fixtures.

1. Give a character two attuned entries of `wand of test sparks|tst` with the ids `a` and `b`.
2. Set `resourcesUsed` to `{"item:a": 7}`. Item `a` is then empty, and item `b` is full.
3. Call `castChoices` for "Fireflies".

Result: The only choice is "dice", and `spent` is "Wand of Test Sparks (1)".

**Build:** The dialog offers the charges of each item that gives the spell.

**Accept when:**

- With an empty first wand and a full second wand, the dialog offers the second wand.
- With two full wands, the player can choose which wand pays.
- The names in the dialog match the names in the resources box, for example with "(1)" and "(2)".
- One wand works as before.
- The action list shows the correct counters.
- A unit test covers two equal items.

**Open points:**

1. Does the Spells tab show one row for both items, or one row for each item? Proposal: one row with two choices.

**Start:** `shared/engine/casting.js` (line 57), `shared/engine/actions.js` (`spellResources`, line 212) and
`shared/engine/evaluate.js` (line 1173 gives only the name of the item to `itemSpells`). The resource already has the
id of the entry in `origin.entryId`. The line numbers are for commit `52891cd`.

## Comments

2026-12-23:

- This ticket comes from a code review of the commits after `6717de8` up to `52891cd`.
- The probe is not in the repository.
- Done. The Spells tab shows one row for equal items, as proposed. The row holds the inventory entries that can pay
  (`charges` in `grantedRows`), and the dialog has one choice for each of them.
- Only an item that is in use pays. Before, an equal item that was not equipped could pay.
- If all equal items have too few charges, the message names the item without a number.
- The action list shows a counter with a name for each equal item, also in the row of the item itself.
