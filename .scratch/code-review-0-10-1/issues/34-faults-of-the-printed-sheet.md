# XP, item spells and areas on the printed sheets (S)

**Status:** ready-for-agent

**Category:** bug

**Blocked by:** None

**Value:** The PDF files say the same as the app.

**Problem:**

- The official sheet has a field for the XP, but the app does not fill it (`shared/sheet-template.js`).
- The official sheet leaves out the spells of items. `spellsOf` is an old copy of `sheetSpells`
  (`shared/engine/spell-list.js:297`).
- `shared/sheet-pdf.js:42` prints only the length for a spell with an area that starts at the caster. The app also
  names the shape. The text for a duration loses a part too. The functions are copies of
  `client/src/lib/format.js:27`.

**Build:**

- Fill the XP.
- Use `sheetSpells` for the official sheet.
- One function for the range and one for the duration, in `shared/`.

**Accept when:**

- Unit tests compare the texts of the app and of both PDF files for each kind of range in the real data.
