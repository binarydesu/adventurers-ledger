# The data check does not read magic variants (S)

**Status:** done

**Category:** bug

**Blocked by:** None

**Value:** The DM sees which values of a homebrew the app does not understand.

**Problem:** `CHECKED_KINDS` in the data check does not have `magicvariant`. Unknown values in `inherits`, for example in `resist`,
go to the sheet, and the data check does not name them.

**Reproduce:** Run the data check with a magic variant that has `inherits: {resist: ["unknown word"]}`.

Result: No note.

**Build:** Check `inherits` with the same rules as an item.

**Accept when:**

- The example gives a note, as the same value in an item does.
- The official data gives no new note.
- A wrong type does not stop the check.

**Start:** `shared/engine/data-check.js` and `test/unit/data-check.test.js`.

## Comments

2026-12-25:

- This finding comes from the same work as ticket 01, by reading the code. Reproduce it first.
- The missing note was real. The check now also covers `requires` and `excludes`, and the sheet names the finding.
- The official data of 5etools 2.42.0 has 0 notes before and after.
