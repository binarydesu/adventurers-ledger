# One kind of monster in two waves (M)

**Status:** ready-for-agent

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
