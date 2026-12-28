# Say what version 1.0 promises (S)

**Status:** done

**Category:** enhancement

**Blocked by:** 01

**Value:** Users and operators know what stays the same in all versions 1.x.

**Problem:** No document says which changes a new version may make.

**Build:**

- Add a part to `docs/FEATURES.md`, and link it from `README.md`. Each version 1.x loads the characters, the parties
  and the backups of 0.9.0 and later. An older version does not have to load a newer file.
- Name the tested versions: Node.js, the browsers, Foundry VTT, `dnd5e` and 5etools.
- Say what has no promise: the API of the server, the format inside the files, and homebrew that breaks the 5etools
  format.
- Say which versions get security updates.

**Accept when:**

- Each promise has a test, or the text says that a person tests it before each release.

**Start:** `README.md`, `docs/FEATURES.md`, the security pages of the three editions.

## Comments

- The part is in `docs/FEATURES.md`. The owner reads it again before 1.0. Tickets 05 and 06 can change the table of the
  tested versions.
