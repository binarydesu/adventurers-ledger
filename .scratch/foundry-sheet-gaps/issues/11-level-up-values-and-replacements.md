# T11: Level-up: changed values and replaced choices (M)

**Status:** done

**Category:** enhancement

**Blocked by:** None

**Value:** A player sees what a new level changes and can replace a choice at the correct time.

**Build:** Show before and after values on the level-up page. Offer a replacement where a curated rule allows it.

**Accept when:**
- Before the player confirms, the page lists changes of hit points, spell slots, spell limits and resources.
- Where a rule allows one replacement, the page offers one and shows the old and the new entry.
- "Cancel" leaves the character unchanged.
- A class level with no replacement rule shows no replacement.

**Start:** `client/src/pages/LevelUp.jsx` (preview), `shared/engine/decisions.js` (`openByAge`),
`client/src/components/Choices.jsx`, `shared/engine/curated.js`.

**Data:** The changed values come from the engine. We could not confirm a data field that says when a player may
replace a choice.

**Open questions:** A curated list, or free replacement with a warning? The "Roll" button now rolls again on each
click (`LevelUp.jsx:127-130`). Must the first roll stay?

## Comments

2026-12-23:

- Fixed in `shared/engine/level-changes.js`. The curated list is `LEVEL_SWAPS` in `curated.js`.
- Decision: a curated list. It has the spells, cantrips, invocations, metamagic, infusions, runes and the 2024 fighting style. The optional rules of 2014 that replace a cantrip at level 4 are not in it, and neither is Mystic Arcanum.
- Decision: "Roll" still rolls again on each click. The table decides which roll counts.
