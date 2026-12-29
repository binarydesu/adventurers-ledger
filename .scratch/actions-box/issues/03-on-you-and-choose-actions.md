# The line "On you" and the dialog "Choose actions"

**Status:** done
**Category:** enhancement
**Blocked by:** None

## What

The effects stand in the box "Actions", and the conditions stand in a box at the end of the tab "Main". Both change
values on every tab. The edit mode of the box "Actions" has its search at the end of the list, and a player does not see
that hidden rows can come back.

## Acceptance criteria

- [x] The line "On you" is below the hit points on every tab. It has a label for each active effect, condition, the
      exhaustion and the concentration. Each label says what it does and has "✕" to end it.
- [x] "+ Effect" and "+ Condition" open a dialog. Without anything on the character, only the two buttons show.
- [x] When the line needs more than one row, a button folds it to small marks in one row. The browser keeps the choice.
- [x] A viewer who cannot change the play state sees the line only when something is on the character.
- [x] "Choose actions" opens a dialog with a search at the top, the filter "All" and "Hidden", and check marks for
      weapons, spells, features and items.
- [x] A feature whose text names no action is in the same list, with a choice of the group.
- [x] A line below the actions names the hidden rows and opens the dialog with only these rows. Ticket 04 replaces it.
- [x] The dialogs are in the walk on a phone.
