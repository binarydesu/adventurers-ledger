# Share a sidekick with a player or with the party (L)

**Status:** ready-for-agent

**Category:** enhancement

**Blocked by:** `09-sidekick-class-and-levels.md`

**Spec:** `.scratch/npcs/spec.md`

**Build:** A sidekick has a setting "Shared with" for each party: nobody, one player or all players. The players see
it on the page "Group" as a card with its picture, its armor class and its hit points. The card opens the stat block.
The players with access change the hit points.

**Accept when:**

- Before the DM shares it, no answer and no live event for a player has the sidekick.
- A player with access sees the stat block and changes the hit points. The change is there for all at once.
- A player cannot change another value, and cannot read the private note or the real name of a sidekick with a name
  for the players. Tests cover the server and the table.
- A sidekick that is shared with one player is not visible for the others, also not in a list of ids.
- After the end of the sharing, or when the player leaves the party, the access ends at once.
- The hit points of each party are separate, as the same sidekick can travel in two parties.
- In the static edition and in the hosted edition, `answers.js` builds each field of the card again.
- The card works on a phone and is in the walk of the phone pages.

**Notes:**

- This is the first part of an NPC that goes to a player. Do a security review of this ticket on its own.

**Start:** `server/notes.js` (pattern for hidden and visible), `client/src/backend/static/answers.js`, the list of
requests that a player may send in the static edition, `changeCompanionHp` in `shared/engine/companions.js`.
