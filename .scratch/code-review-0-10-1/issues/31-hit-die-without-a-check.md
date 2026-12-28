# The data check does not see a wrong hit die (S)

**Status:** ready-for-agent

**Category:** bug

**Blocked by:** None

**Value:** A fault in homebrew gives a note and not wrong hit points.

**Problem:** `shared/engine/data-check.js:442` does not look at `hd.faces`. With the text "10" in place of the number,
a fighter of level 1 has 102 hit points and not 12. With other text, there are no hit points. The check says nothing.

**Build:**

- Check `faces` as a whole number of a real die.

**Accept when:**

- A unit test for a text, a wrong number and a missing value.
