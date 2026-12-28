# The entry in the menu of the site needs a change by hand (M)

**Status:** needs-triage

**Category:** enhancement

**Blocked by:** None

**Value:** The Ledger is in the menu of the site without an edit of a 5etools file, also after an update of 5etools.

**Problem:** The menu is in `js/navigation.js` of the 5etools site. The README tells the user to add one line there. An
update of 5etools removes the line again. Without the line, the page is not in the menu, and the menu marks no page as
open. A 5etools site has no setting for more entries in the menu.

**Decide:**

- A: A script in the zip that adds the line. It changes nothing when the line is there, and it stops with an error when
  it does not find the place. The user runs it after each update of 5etools.
- B: The Dockerfile for a build at home, as `docs/adr/0002-container-of-the-static-edition.md` describes it. It does not
  exist yet, and it can use the script of A.
- C: The page `ledger.html` adds the entry itself. This works only on that page, so the way from the other pages is
  still missing.

The recommendation is A first, and then B with the same script.

**Accept when (A):**

- One command adds the entry below "Stat Generator". A second run changes nothing.
- A test runs the script on a copy of the menu file with synthetic content, and checks the error for an unknown file.
- `docs/static/README.md` has the command for the first install and for an update.
