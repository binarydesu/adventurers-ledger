# A roll in the preview of a monster is not secret (S)

**Status:** done

**Category:** bug

**Blocked by:** None

**Value:** The DM decides who sees a roll.

**Problem:** On "Prepare", the DM can open the monsters for a new NPC (`Npcs.jsx:121`) and for a picture
(`NpcPicture.jsx:50`). These two previews have no control "Secret rolls". A roll there goes to the log of all players.
`at-the-table/12` asks for a secret roll by default, and for a sign before the roll.

**Build:**

- Give both places `forDm`, as the other lists of monsters of the DM have it.

**Accept when:**

- A browser test rolls in both previews. The players do not see the roll.

## Comments

2026-12-28: Done.
