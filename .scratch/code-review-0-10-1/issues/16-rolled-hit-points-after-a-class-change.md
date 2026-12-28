# A roll for hit points stays after a change of the class (S)

**Status:** done

**Category:** bug

**Blocked by:** None

**Value:** The page of the level-up shows the hit points that the character gets.

**Problem:** `client/src/pages/LevelUp.jsx:77`, `:189`: roll 10 on a d12 and then select a class with a d6. The page
says "rolled 10", but `shared/engine/evaluate.js:1316` ignores the value and uses 4.

**Build:**

- Remove the roll when the class changes.

**Accept when:**

- A test changes the class after the roll. The page asks for a new roll or shows the average.

## Comments

2026-12-28: Done. The chips and the list use one function.
