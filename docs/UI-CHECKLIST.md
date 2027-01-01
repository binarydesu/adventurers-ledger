# UI checklist

Use this list to check a change of the user interface, or to review the app. It is short on purpose. A finding needs the number of the rule, the place, a screenshot or a measured value, and a severity.

## How to review

1. Do the tasks below with fresh eyes. Do not read the code first.
2. At each step, ask the four questions of a cognitive walkthrough. One "no" is a finding.
   - Does the user know that this step is necessary?
   - Does the user see the control?
   - Does the label say what the user wants to do?
   - Does the user see after it that it worked?
3. Then check the rules on each page: 1280 x 800 (computer), 820 x 1180 and 1180 x 820 (tablet) and 390 x 844 (phone), day and night mode, mouse, touch and keyboard.

| Severity | Meaning |
|---|---|
| 1 | Cosmetic |
| 2 | Slows some users down |
| 3 | Many users fail or take the wrong way |
| 4 | Data loss, or a main task is not possible |

## Tasks

- T1. Make a first character without any knowledge of the app, and find it again after a reload.
- T2. Take damage, use a spell slot, roll an attack and take a long rest.
- T3. As a DM, make a party and get a player into it.
- T4. As a player, join with the invite code (server edition) or the invite link (static edition and hosted edition), first without a character and then with one.
- T5. Static edition and hosted edition: the table closes during the game. Say what still works, and leave the party.
- T6. Static edition and hosted edition: save all characters to a file and load them again.
- T7. Hosted edition: open an invite link in a new browser. Choose the data, make a character and join.
- T8. Something fails: a wrong invite code or link, a broken file, no internet.

## Rules

**Status and feedback**

- R1. Every action shows a result within one second, or shows that it runs.
- R2. An empty area says what will be there and has the way to fill it. "Nothing here" never shows while data loads. Before a search, a list that waits for one shows only the search and the filters. It has no empty table and no control that does nothing yet.
- R3. The user can always tell whether data is saved, live, or an old copy.

**Words**

- R4. One name for one thing on all pages, and the word of the game or of 5etools where one exists. No words of the code, such as "sync", "peer" or "document".
- R5. A button says what happens ("Open the table"), not "OK" or "Yes".
- R6. A text is as short as possible and says the consequence before the user acts.

- R28. A label starts with a capital letter: a button, an option of a list, a chip, a tag, a status, a heading, a field and a line that stands alone. The rest of the label is in small letters, except names of the game (sentence case). Text that continues a line starts small, for example a unit after a value or a hint after a name. A name of the data that is an option also starts with a capital letter. The stored value does not change.

**Errors**

- R7. An error says what is wrong and what to do now, beside the place where it happened. It blames nobody and has no code.
- R8. The app prevents an error where it can: a control that cannot work is off and says why.
- R9. A confirmation comes only before something that cannot be undone. It names the thing and the result.

**Order on the page**

- R10. The main action of a page is visible without scrolling, and it is the only primary button of its group. In a dialog, the title and the buttons stay visible in a low window.
- R11. Things that belong together stand together. Rare functions go into a menu.
- R12. Fields, tables and boxes of one page share their edges. Table lines have no gaps.
- R13. The page has no horizontal scroll at 390 px, and no text is cut off without a way to read it. No text lies on top of other text, also with long names. `test/helpers/phone-pages.mjs` checks this on a touch screen in all editions, in the sizes of a phone and a tablet. Add each new page and dialog there. A unit test fails for a dialog that is not in the list `DIALOGS` of this file. `test/static/tablet.spec.js` opens the same dialogs on a tablet and turns it, and it plays on a tablet with a finger only.

- R27. Text keeps a distance from the sides of its box: at least 3 px, also in a narrow box. A box that gets too narrow shows the short name or leaves out what only adds to the value. `tightText` in `test/helpers/layout.mjs` measures this.

**Same as the site**

- R14. The page looks and works like the other pages of 5etools: compact, same colors, same kind of lists and filters. The same control looks the same everywhere. Red small capitals are for names of the game, and the text of the rules has its own ground (`.stats--rules`). The title of a dialog for a function has plain letters. In a 5etools site, a part of the site, such as its filters or its dice roller, comes before an own one.

**Reach**

- R15. A target is at least 24 x 24 CSS px, or has that much free space around it.
- R16. Everything works with the keyboard. The focus is visible, no bar covers it, and Escape closes a dialog.
- R17. Text has a contrast of at least 4.5 to 1, and color is never the only sign.
- R18. The app does not ask twice for what the user entered before.
- R26. Each page works and looks right in Chrome, Edge, Firefox and Safari, on a computer, a tablet and a phone. No function needs a mouse, a hover or a function that only one browser has. If a browser cannot do something, the page offers another way or says so.

**Values and choices**

- R29. Each bonus, penalty, advantage and disadvantage names its reason near the value, for example "Disadvantage: heavy armor".
- R30. The app calculates what a player needs at the table, and the result is on the sheet. A rule text alone is not enough, for example for the length of a jump.
- R31. A click does what the look promises. A value that looks like a roll rolls. A value that opens an information window has an information mark.
- R32. A list with more than one value in a row has a heading for each column.
- R33. A long list of options opens the large window with search, filters and the description of an option. A choice from more than one kind, for example a language or a tool, asks for the kind first and then shows the list of this kind.
- R34. The user sees what an option does before the selection.
- R35. The whole row reacts to a click, not only a small button in it. A list that the user must work with is open from the start.
- R36. A change saves itself. Only a new thing has a button to confirm it, and "Cancel" stores nothing.
- R37. No control is two times on one page.
- R38. A list of game content starts with the rules version of the character. The other version is in the filter.

### Getting around

- R19. The pages of one thing, for example of a party, have the same row of links in the same place and in the same order. The current page is marked. What counts for all of these pages, for example whether the table is open, is above the row and stays there on each page. Each page has an address, so "Back" and a link work.
- R20. On a phone, this row has at most six links, and all of them show without scrolling. A thing with more pages puts two together or moves a rare one into the menu "More".
- R21. The things that a user needs in each session are on the page. Rare or final actions, such as "Leave party", are in the menu "More".
- R22. On a phone, the first field of a form is on the first screen. A choice between ways to do a task is one low row, and only the selected way has its text. An action, such as "Import", is not in that row.
- R23. A click that only shows a thing does not look like a selection. The page says at once that the thing is not selected, and the button to select it is in view, also below a long text. There is only one such button for a list. While the shown entry is not selected, it has the place of "Next". The button that adds the starting equipment has this place too.
- R24. A part that changes its content after a click keeps its height, for example a picture with more than one view. The page does not move below the pointer.
- R25. A colored box is only for a message about something that happened or that the user must do. What is always true stands as plain text, below the main content. The user can close a message about something that happened (`Banner` in `components/ui.jsx`). It goes by itself when nobody needs it later. A message about a state that goes on, such as "offline", stays.

## Sources

- [Ten usability heuristics](https://www.nngroup.com/articles/ten-usability-heuristics/) (R1 to R11, R14)
- [Cognitive walkthroughs](https://www.nngroup.com/articles/cognitive-walkthroughs/) (the four questions)
- [Severity ratings](https://www.nngroup.com/articles/how-to-rate-the-severity-of-usability-problems/), [empty states](https://www.nngroup.com/articles/empty-state-interface-design/) (R2), [confirmation dialogs](https://www.nngroup.com/articles/confirmation-dialog/) (R5, R9)
- [WCAG 2.2](https://www.w3.org/WAI/standards-guidelines/wcag/new-in-22/) (R15 to R18), [GOV.UK error messages](https://design-system.service.gov.uk/components/error-message) (R7)
- [Apple: segmented controls](https://developer.apple.com/design/human-interface-guidelines/segmented-controls) (R19, R20, R22), [tabs](https://www.nngroup.com/articles/tabs-used-right/) (R19, R20), [hidden navigation](https://www.nngroup.com/articles/find-navigation-mobile-even-hamburger/) (R20), [progressive disclosure](https://www.nngroup.com/videos/progressive-disclosure/) (R21)
- Reports of users of this app (R2, R10, R12, R13, R22 to R25, R27 to R38)
