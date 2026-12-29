# Dialogs that no phone test opens (M)

**Status:** done

**Category:** enhancement

**Blocked by:** None

**Value:** A dialog that does not fit on a phone does not reach a release.

**Problem:** R13 in `docs/UI-CHECKLIST.md` asks for each dialog in `test/phone-pages.mjs`. Missing: official sheet,
levels of the party, award XP, assign to a party, own item, scrolls, compare, filters, give an item, findings, import
of a blocklist, picture of a character.

**Build:**

- Add these dialogs.
- Add a check that finds a dialog without a test.

**Accept when:**

- The phone tests open each of them in all editions that have it.

## Comments

2026-12-28: The phone tests open every dialog but one: the stat block of a shared sidekick, which needs two browsers. It
is the same dialog as the one of the initiative. The findings of a homebrew file, the partner content, the backup and a
blocked party are only tested in the server edition. The list `DIALOGS` in `test/phone-pages.mjs` has each dialog, and
`test/unit/dialogs-on-phones.test.js` fails for a new dialog without a test. The new tests found one fault: in the
dialog for the picture, the button "Background" was cut off on a narrow phone.
