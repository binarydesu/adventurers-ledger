# Sidekicks in the planner and in the initiative (M)

**Status:** ready-for-agent

**Category:** enhancement

**Blocked by:** `02-npcs-in-the-fight.md`, `12-share-a-sidekick.md`

**Spec:** `.scratch/npcs/spec.md`

**Build:** A sidekick that travels with the party is on the side of the group. The planner counts it as a character of
its level. "Show to players in initiative" and "Add the party" also add it.

**Accept when:**

- The DM can leave a sidekick out of an encounter, as a character that is absent.
- The difficulty changes with the sidekick, and the page says that it counts as a character.
- In the initiative, the hit points of a shared sidekick are those of its card. A change at one place is there at the
  other place.
- The players see the hit points of a shared sidekick. Of one that is not shared, they see what they see of a monster.
- "End the fight" keeps the hit points of the sidekick.
- The players with access can send the initiative of the sidekick.

**Start:** `fighters` in `shared/encounter-plan.js`, `assess` in `shared/engine/encounter.js`, `endFight` in
`shared/initiative.js`, `redactInitiative` in `server/api.js`.
