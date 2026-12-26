# Share a sidekick with a player or with the party (L)

**Status:** done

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

## Comments

2026-12-26:

- Done. The page "Group" has a part "Sidekicks" below the characters. The DM sees each sidekick that travels with the party and
  the setting "Shared with". A player sees only the ones with access, and nothing says that there are others.
- A party stores `sidekicks: [{npcId, sharedWith, hp, version}]`. `sharedWith` is null, "all" or the id of a user. The access is
  not stored anywhere else. The server asks for it at each request and at each live event.
- The page sends a change of the hit points and not the new value ("5 damage"), so two players at the same time both count. The
  server keeps the value from 0 to the maximum.
- `hp: null` is a sidekick without damage. It stays full when a level raises the maximum. A hurt one keeps its value, and a lower
  maximum caps it. This is the same as for a character.
- An NPC whose hit points are no number has a card without a field for them.
- "All players" also counts for a player who joins later. A share with one player ends with the last character of the player in the
  party, and it does not come back when the player joins again. It is also not in the trash and not in the file of the static
  edition, because a party comes back from there without its players.
- A sidekick that does not travel with the party any more loses its share and its hit points there.
- With a name for the players, the real name and the name of the copied monster go out of all texts of the stat block at every
  depth. The picture stays away when its address tells one of them. A word of a name with a small letter is not a name, so there
  only the whole name counts. Without a name for the players, they read the texts of the DM as they are.
- The card has no key of the class, no key of a monster and no source.
