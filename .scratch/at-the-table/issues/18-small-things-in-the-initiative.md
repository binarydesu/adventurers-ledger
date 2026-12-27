# Small things in the initiative and in the dice messages (S)

**Status:** done

**Category:** bug

**Blocked by:** None

**Value:** The buttons and messages say what they do.

**Problem:** The question before "Empty the list" has a button "Delete". At 320 px, the info sign behind a name can
stand alone in a second line. On a phone, the message after a roll on a table shows only the number and not the text
of the line.

**Build:** The button of the question says "Empty the list". The sign stays with the last word of the name. The
message has the text of the line.

**Accept when:**

- The three places are right at 320, 390 and 1280 px.

**Start:** `client/src/pages/Initiative.jsx`, `Confirm` in `client/src/components/ui.jsx`, `roll` in
`client/src/lib/app.jsx`.

## Comments

2026-12-26:

- This finding comes from the work on the NPCs and on the tools for the table.

2026-12-27:

- Before the change: the button said "Delete", at 320 px the sign of "Sir Reginald Quillfeather Bart" stood alone,
  and the message on a phone was "Rumors: 2 (secret)".
- Decision: The message is "label: total · text of the line". A long message now takes the width of the window, and not
  only half of it.
