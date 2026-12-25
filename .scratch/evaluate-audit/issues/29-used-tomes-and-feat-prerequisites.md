# A read tome does not count for the prerequisite of a feat (S)

**Status:** needs-triage

**Category:** enhancement

**Blocked by:** None

**Value:** A character with a score from a read tome can take a feat without a warning.

**Problem:** Since ticket 14, items do not count for the prerequisite of a feat. This is correct for an item that the
character wears. A tome or a manual raises the score for ever after the character reads it. The app has only the item
in the inventory for this.

**Open points:** Do items count that raise a score and its maximum for ever? The data has no field for this. Proposal:
keep the rule and tell the player in the warning to use a custom modifier.

**Build:** Decide first. Then change the prerequisite or the text of the warning.

**Accept when:**

- The prerequisite uses the increase of a read tome in the way that the owner decides.
- A worn item still does not count.

**Start:** The prerequisite of a feat in `shared/engine/evaluate.js`, and `test/unit/feat-prerequisite.test.js`.

## Comments

2026-12-25:

- This finding comes from the work on ticket 14.
- A custom modifier for the ability score counts already. The player can use it instead of the item.
