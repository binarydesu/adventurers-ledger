# A reader of a sheet gets an empty tab (S)

**Status:** done

**Category:** bug

**Blocked by:** None

**Value:** Each tab of the sheet has content.

**Problem:** `client/src/pages/Sheet.jsx:670`, `:783`: a person who can only read the sheet sees the tab "Settings"
without content.

**Build:**

- Hide the tab, as the page does with "Journal".

**Accept when:**

- A test opens the sheet of another player. The tab is not there.

## Comments

2026-12-28: Done. The tab was "Modifiers".
