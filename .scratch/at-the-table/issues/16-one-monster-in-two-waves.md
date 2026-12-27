# One kind of monster in two waves (M)

**Status:** done

**Category:** enhancement

**Blocked by:** None

**Value:** The DM can plan three goblins at the start and three more in round 3.

**Problem:** A monster stands in an encounter once, with one number and one round of arrival. A second row with the
same monster is not possible.

**Build:** A row of the planner can be split. Each part has its own number and its own round.

**Accept when:**

- The same monster or NPC can have two rows with different rounds.
- The difficulty counts all rows.
- "Show to players in initiative" numbers the monsters of both rows without a gap.
- Old encounters and backups load as before.

**Start:** `parseEncounter` in `shared/encounter-plan.js`, `monsterTable` in `client/src/components/Encounters.jsx`.

## Comments

2026-12-26:

- This finding comes from the work on the NPCs and on the tools for the table.

2026-12-27:

- Decision: An encounter stores the same monster once for each round. The server refuses two rows with the same monster
  and the same round, and the planner makes one row of them. A row has room for 30 monsters as before.
- Decision: "Split" moves half of the monsters to the next round that has no row of this monster yet. The DM then changes
  the numbers and the round. The limit of 15 counts rows.
- Decision: "Show to players in initiative" adds the rows of the start first, so the players do not see a gap for a later
  wave. A single monster of the start gets the number 1 when more of its kind arrive later.
- A dialog that adds a monster again raises the number of its first row.
