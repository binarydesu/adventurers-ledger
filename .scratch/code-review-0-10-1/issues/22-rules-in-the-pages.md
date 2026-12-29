# Rules of the game in pages and components (S)

**Status:** done

**Category:** enhancement

**Blocked by:** None

**Value:** A rule is in one place, and a unit test can check it.

**Problem:** `CLAUDE.md`: "Rules go in `shared/engine`". Rules in the client: the average hit points (`Sheet.jsx:512`,
`LevelUp.jsx:159`, a copy of `evaluate.js:1317`), the numbers of exhaustion (`Sheet.jsx:212`), `pointBuyFor`
(`Builder.jsx:227`) and the bonus for a concentration check (`ConcentrationCheck.jsx:16`).

**Build:**

- Move them to `shared/engine` and call them from the pages.

**Accept when:**

- Unit tests cover the moved functions. The pages show the same values as before.

## Comments

2026-12-28: The rules are in `shared/engine/hit-points.js`, `curated.js`, `randomize.js` and `concentration.js`.
`test/unit/rules-for-pages.test.js` checks them.
