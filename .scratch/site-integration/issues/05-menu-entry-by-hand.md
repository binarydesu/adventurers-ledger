# The entry in the menu of the site needs a change by hand (M)

**Status:** ready-for-agent

**Category:** enhancement

**Blocked by:** None

**Value:** A person who builds an own image of a 5etools site gets the Ledger in the menu without an edit by hand.

**Problem:** The menu is in `js/navigation.js` of the 5etools site. The README tells the user to add one line there. An
update of 5etools removes the line again. Without the line, the page is not in the menu, and the menu marks no page as
open. A 5etools site has no setting for more entries in the menu.

**Decision of the owner (2026-12-29):** The zip gets no script. The entry comes by itself only in the build of an own
image, as `docs/adr/0002-container-of-the-static-edition.md` describes it. For all other sites, the line by hand in
`docs/static/README.md` stays.

**What to do:**

- Write the Dockerfile. It takes the image of a 5etools site that the user names, and adds the files of the zip.
- The build adds the line below "Stat Generator" (`page: "statgen.html"`) in `js/navigation.js`.
- The build adds the files of the Ledger to the precache list of the service worker, if the site has one.
- The project publishes no such image, and no workflow builds one.

**Accept when:**

- The build adds the entry. A second run of this step changes nothing.
- A test runs the step on a menu file with synthetic content. For an unknown file, the step stops with an error.
- `docs/static/README.md` keeps the line by hand, and names the build of an own image as the other way.
