# FOUNDRY.md misses the new item flags (S)

**Status:** done

**Category:** enhancement

**Blocked by:** None

**Value:** The document says what an export has.

**Problem:** `docs/FOUNDRY.md` says that each inventory item has a flag with its reference (`ref`, or `variant` and
`base`). Since commit `b6d1960`, the flag also has `name`, `weight` and `notes`, if the player changed them. The
importer reads them. Since commit `6b4187a`, the export also gives the token a size. The document has neither.

**Build:** Add the flags and the token size to the document.

**Accept when:**

- "The flag of this app" lists `name`, `weight` and `notes`.
- The export part says why the token has a size.

**Start:** `docs/FOUNDRY.md` (line 62), `shared/foundry.js` (`prototypeToken` and the item flags) and
`shared/foundry-import.js`. The line number is for commit `4eedcdf`.

## Comments

2026-12-23:

- This ticket comes from a code review of the commits after `f2416e8` up to `4eedcdf`.
- The probe is not in the repository.
- Done. The document also names the flags `spell` and `custom`, which it missed too.
