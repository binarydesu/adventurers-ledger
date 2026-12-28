# The details show other prerequisites than the list (S)

**Status:** done

**Category:** bug

**Blocked by:** None

**Value:** The list and the details say the same.

**Problem:** `prereqText` and the names of the feat categories in `EntityView.jsx:40`, `:60`, `:129` are copies of
`FilterList.jsx:408`. They are different already. The details leave out the prerequisites `feature` and
`spellcastingPrepared`, and show one category as its code. `evaluate.js:3074` has a fourth list of the categories.

**Build:**

- One function and one list in `shared/`.

**Accept when:**

- A unit test covers each kind of prerequisite and each category in the real data.

## Comments

2026-12-28: The texts are in shared/prerequisite.js. A real-data test finds a kind or a category without a text.
