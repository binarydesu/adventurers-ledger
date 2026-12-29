# A demo with invented data (M)

**Status:** ready-for-agent
**Category:** enhancement
**Blocked by:** None

**Value:** A visitor sees a sheet and a party in one click, without 5etools data.

**Problem:** "Open the app" in `README.md` leads to the hosted edition. It first asks for the address or the ZIP file of
a 5etools
copy. A visitor without one sees nothing of the app.

## What

- Add a button "Try the demo" to the start of the hosted edition, beside the choice of the rules data.
- The demo has a small set of invented data: a few classes, species, backgrounds, spells, items and monsters. It has
  readable names, not "Test ...". The generator is in the repository, as for `test/fixtures`.
- It has two finished characters and one party with an encounter, so that no page is empty.
- A line at the top says that this is a demo with invented data, with a button that ends it.
- The demo uses a storage of its own. It never mixes with the characters of the user, and its end removes it.
- The browser loads the demo data only after the click. The service worker does not load it in advance.

## Acceptance criteria

- [ ] One click leads from the start page to a sheet with values.
- [ ] The set contains no content of a rulebook, and no link or preset for a 5etools copy. The checks in `test/hosted`
      stay as they are.
- [ ] Own characters and the chosen rules data are the same before and after a demo. A test proves it.
- [ ] The demo works on a phone, and `test/helpers/phone-pages.mjs` has its new parts.
- [ ] `README.md`, `docs/hosted/README.md` and `docs/HOSTED.md` name the demo.

## Notes

- The other two editions do not need it. The server edition has an operator, and the static edition has data.
- The version plan stops new functions if ticket 02 is accepted. This ticket is an exception, because it changes only
  the
  first step.
