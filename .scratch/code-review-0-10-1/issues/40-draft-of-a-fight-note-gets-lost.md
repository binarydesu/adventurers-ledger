# The report of a fight gets lost (S)

**Status:** done

**Category:** bug

**Blocked by:** None

**Value:** The DM does not lose the report before it is saved.

**Problem:** `client/src/pages/PartyNotes.jsx:73` removes the draft when the page opens. When the DM selects "Save as
a note", opens another tab of the party and comes back, the report is gone. `at-the-table/08` says: "The text stays in
the memory of the browser tab until the DM saves the note."

**Build:**

- Remove the draft only after a good save.
- Write each change of the DM back to the draft.

**Accept when:**

- A browser test changes the tab before the save. The text with the changes is still there.

## Comments

2026-12-28: Done. Each new note keeps its text until the save, not only the report. The test found one more fault: the
click on "Save as a note" could leave the page where it was. This is fixed too.
