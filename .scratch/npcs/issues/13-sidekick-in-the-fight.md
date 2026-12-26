# Sidekicks in the planner and in the initiative (M)

**Status:** done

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

## Comments

2026-12-26:

- Done. A sidekick in the list is a combatant with `sidekick: true` and its `npcId`. It is there once. The card has its hit points,
  its name, its armor class and its bonus, and the server puts them into each answer. A list from the page cannot change them.
- "Shared" means shared with the player who looks. A sidekick that the DM shares with one player is a monster for the others: a
  status and no hit points, and nothing says that it is a sidekick.
- The page of the DM sends a change of the hit points to the card and not into the list. "Undo" takes the same number back, so a
  change that a player made in the meantime stays. Without a connection, such a change fails with a message and does not wait.
- "End the fight" keeps the sidekicks and the players in the list without a value. "Empty the list" and "Remove" take the sidekick
  out. The hit points stay at the card each time.
- "Show the real name" in the initiative counts for the list only. The card keeps the name for the players.
- A sidekick that the DM adds with the search of the monsters is the one of the party, when it is not in the list yet and "How
  many" is 1. As a monster of an encounter, or as a second one, an NPC is a monster with hit points of its own.
- When the sidekick leaves the party or the DM deletes it, it stays in the fight as a monster with its last hit points.
- The planner stores a sidekick that is left out with the characters that are absent. "Give XP" counts the sidekicks that take part,
  as the planner does for the number of each character.
- The players see the hit points in the initiative and change them on the card on "Group".
