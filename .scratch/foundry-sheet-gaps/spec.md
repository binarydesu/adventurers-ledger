# Spec: gaps to the Foundry dnd5e character sheet

The analysis is in `docs/backlog/foundry-sheet-gaps.md`. It compares the two sheets. It also has the done
tickets T1 to T5 and the list of items that are out of scope.

The tickets T6 to T15 are the files 06 to 15 in `issues/`. The numbers 01 to 05 stay unused.

## Order

The order follows the value for players at the table. Sizes: S is small, M is medium, L is large.

## Rules for all tickets

- Put rule logic in `shared/engine` and test it with the synthetic fixtures.
- Put new text in `client/src/i18n/en.js`.
- Add each new character field to the validation in `shared/character.js`. Old characters must still load.
- Add no package.
- Take no code and no game content from dnd5e or from a module. The tickets describe behaviour only.

## Dependencies

In the original plan, the "New day" part of T5 and the player side of T13 use the dialog from T3.
T3 and T5 are done, so no open ticket has a blocker.

## Code references

The line numbers in the gap table of the analysis are for commit `9b9c1ff`. Check the code references of a
ticket before you start it.
