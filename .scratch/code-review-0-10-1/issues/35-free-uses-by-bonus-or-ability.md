# Free uses by proficiency bonus or ability count as one (S)

**Status:** done

**Category:** bug

**Blocked by:** None

**Value:** A character has all free uses of a granted spell.

**Problem:** `shared/engine/evaluate.js:953` reads the number of uses with `parseInt(n, 10) || 1`. The data also has
`pb`, `int` and `cha`. They become 1. Examples: a 2024 forest gnome of level 9 has 1 use and not 4, and two subclasses
with an ability of 18 have 1 use and not 4.

**Build:**

- Use the proficiency bonus or the modifier of the ability, and at least 1.
- Look for other names of this kind in the real data.

**Accept when:**

- A test with real data covers the three examples and finds no other unknown name.
- The counters on the sheet and the Foundry export have the same number.

## Comments

2026-12-28: Done. The data has the names `pb`, `int` and `cha`. The app reads each ability. A real data test fails
when another name comes.
