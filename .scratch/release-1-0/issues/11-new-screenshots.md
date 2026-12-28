# New screenshots for the README (S)

**Status:** done

**Category:** enhancement

**Blocked by:** None

**Value:** A visitor sees the app as it is.

**Problem:** The pictures in `docs/screenshots` are from 2026-12-26. The box "Actions", the filters and the lists
changed after that.

**Build:**

- Make the four pictures again with synthetic data, at the same sizes.
- Keep the script that makes them, so that the next time takes one command.

**Accept when:**

- The pictures show the version of the release, and no game content.

**Start:** `docs/screenshots`, `test/fixtures/make-fixtures.mjs`.

**Not necessary for 1.0.** Do it last, so that the pictures do not get old again.

## Comments

- `node test/screenshots.mjs` makes the four pictures with the hosted edition, two players and one DM. If the pages
  change again before 1.0, run it again.
