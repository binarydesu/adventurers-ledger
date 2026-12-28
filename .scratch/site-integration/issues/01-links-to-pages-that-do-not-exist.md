# Links to pages that a 5etools site does not have (S)

**Status:** ready-for-agent

**Category:** bug

**Blocked by:** None

**Value:** No link in a rules text leads to "page not found".

**Problem:** `FIVETOOLS_PAGES` in `shared/tags.js` has `senses.html`, `skills.html` and `itemmastery.html`. A 5etools
site has no such pages. It shows these entries only in a window over the text ("faux page" in its `render.js`). The
tags `skill`, `sense` and `itemMastery` become links in `Entries.jsx` and in the Foundry export
(`shared/foundry-text.js`). A comparison with 5etools 2.42.1 found 2634, 734 and 13 of these tags in the data files,
without adventures and books.

**Build:**

- Remove the three pages from `FIVETOOLS_PAGES`. The text of the tag stays, without a link.

**Accept when:**

- The three tags are plain text in the app, in all editions, and in the Foundry export.
- A test with real data compares the pages in `FIVETOOLS_PAGES` with the files of the 5etools copy.

**Not in this ticket:** a window of the app with the text of a skill, a sense or a mastery property.
