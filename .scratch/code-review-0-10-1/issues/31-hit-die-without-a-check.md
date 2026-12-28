# The data check does not see a wrong hit die (S)

**Status:** done

**Category:** bug

**Blocked by:** None

**Value:** A fault in homebrew gives a note and not wrong hit points.

**Problem:** `shared/engine/data-check.js:442` does not look at `hd.faces`. With the text "10" in place of the number,
a fighter of level 1 has 102 hit points and not 12. With other text, there are no hit points. The check says nothing.

**Build:**

- Check `faces` as a whole number of a real die.

**Accept when:**

- A unit test for a text, a wrong number and a missing value.

## Comments

2026-12-28: Done. A number as text, such as 10 or d10, is clear, so the check takes it. Everything else gets a note,
and the class has a d8.
