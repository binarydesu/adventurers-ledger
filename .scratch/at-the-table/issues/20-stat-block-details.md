# Details of a stat block that are wrong or missing (S)

**Status:** done

**Category:** bug

**Blocked by:** None

**Value:** The DM reads the same values as in the book.

**Problem:** The finder of attacks gets no range from "ranged 150/600 ft.". The line of resistances can have a comma
at a wrong place before a note. A table in a stat block loses the roll of its first cells. The tag for the own spell
save DC shows nothing.

**Build:** Correct the four places.

**Accept when:**

- Each place has a unit test with synthetic data.
- A run over the real data shows no entry that gets worse.

**Start:** `monsterAttacks` in `shared/engine/companions.js`, `damageText` and `cleanEntries` in
`shared/monster-stat.js`, `stripTags` in `shared/util.js`.

## Comments

2026-12-26:

- This finding comes from the work on the NPCs and on the tools for the table.

2026-12-27:

- All four errors showed in a test on synthetic data, and all four are corrected.
- A note follows its types with a space, as the book has it. Two groups still have a comma between them.
- A cell of a table keeps its roll only as whole numbers, and `pad`.
- Run over the real data: the range of 39 attacks is new. The lines of defenses lost only commas. Three texts with the tag for the own spell save DC changed. The data has no table with such a cell in a stat block, so only the unit test checks that.
- A later commit also corrected three related places: the tag for the own spell attack, words before the types
  of a defense, and a semicolon beside a group with a note. So a resistance with a condition no longer counts always for
  the hit points of a beast form. Run over the real data: a copy of each monster as an NPC has the same lines.
