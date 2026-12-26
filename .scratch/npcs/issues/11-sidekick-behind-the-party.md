# A hint when a sidekick is behind the party (S)

**Status:** ready-for-agent

**Category:** enhancement

**Blocked by:** `09-sidekick-class-and-levels.md`

**Spec:** `.scratch/npcs/spec.md`

**Build:** The page "Prepare" shows a hint at a sidekick when the average level of the party is higher than its level.
The hint opens the dialog for the next level.

**Accept when:**

- The average is the one of the characters in the party, rounded down.
- The DM can set in which parties a sidekick travels. A party without it gives no hint.
- The hint goes away after the step. It never changes the level by itself.
- A sidekick that travels in two parties follows the party of the open page, and the hint names it.

**Start:** the list of NPCs from ticket 01, `Party.jsx` in `client/src/pages`.
