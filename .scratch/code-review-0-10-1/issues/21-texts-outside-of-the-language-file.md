# Texts of the app outside of en.js (M)

**Status:** done

**Category:** enhancement

**Blocked by:** None

**Value:** A translation covers the whole app.

**Problem:** `CLAUDE.md`: "UI text goes in `client/src/i18n/en.js`". Texts in the code: `ui.jsx:53` ("Close" of each
dialog), `App.jsx:75`, `ErrorBoundary.jsx:21`, `Sheet.jsx:212`, `:400`, `:418`, `Roster.jsx:49`,
`NewCharacter.jsx:107`, `:118`, `:126`, `Homebrew.jsx:66`, `Admin.jsx:43`, `:81`, `:141`, `:168`, `EntityView.jsx:44`,
`FilterList.jsx:206`, `Initiative.jsx:231`, `SpellSlots.jsx:16`, `:25`, `Counter.jsx:24`.

**Build:**

- Move the texts to `en.js`.
- Add a check to `test/unit/i18n.test.js` that finds texts in JSX, with a list of exceptions.

**Accept when:**

- The check finds no text outside of `en.js`.
- The app looks the same in English.

## Comments

2026-12-28: All texts of the pages and the components are in `en.js`. A test in `test/unit/i18n.test.js` finds a text of
its own in a page or a component.

2026-12-29: The labels of the facts in `EntityView.jsx` are in `en.js` too. The texts that the app makes from the game
data stay English, as the data itself: prerequisites, ranges, durations, speeds and lists of proficiencies.
