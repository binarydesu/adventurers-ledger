# Roll on a table of the books (M)

**Status:** done

**Category:** enhancement

**Blocked by:** None

**Value:** One click gives a result of a table, for example a trinket or an effect.

**Problem:** The data has about 1400 tables with a die in the first column. The app shows such a table, but the user
rolls the die and looks for the line.

**Build:** A table with a die in the head of its first column has a roll button there. A click rolls, marks the line
and puts the roll with the text of the line into the dice log. It follows the same rules as each other roll of this
user.

**Accept when:**

- The button is there for each table where the app can read the die and each line. Other tables look as before.
- The ranges "1-3", "01-05" and "00" as 100 work.
- The line with the result has a mark and is in view, also on a phone.
- The log has the name of the table and the text of the line, cut to a limit.
- In a party, the players see such a roll as they see other rolls. The text goes through the check of the table in the
  static edition.
- The button works with the keyboard, and a screen reader reads the result.
- A test with real data counts how many tables of the books the app can read.

**Notes:**

- The label of a roll has at most 80 characters. The text of the line needs a field of its own.
- A cell can also be an object with `roll` (`exact`, or `min` and `max`).

**Start:** the case `table` in `client/src/components/Entries.jsx`, `shared/dice.js`, the route for rolls in
`server/api.js`, `readRoll` in `client/src/backend/static/answers.js`.

## Comments

2026-12-26:

- This is the first half of the idea of own roll tables. The owner decided the open points.
- Decisions of the work: The server rolls, so the page sends the lines of the table with the roll, and the server picks
  the text. The log keeps only this text, with at most 300 characters. The page shows the button only when each result of
  the die has exactly one line. A table without a caption has the name of its entry and the head of its second column. A
  line without a number ("—") gets no roll. The table of a stat block follows the box "Secret rolls".
- Result of the test with real data: The app can read 538 of 539 tables with a die in its own entries, and 2259 of 2294
  in the texts of the books and adventures. The others have a level in the die, two dice, groups of lines or a gap.
