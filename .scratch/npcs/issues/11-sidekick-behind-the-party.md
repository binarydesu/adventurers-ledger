# A hint when a sidekick is behind the party (S)

**Status:** done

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

## Comments

2026-12-26:

- Done. The form has "Travels with" with a check mark for each party of the DM. `sidekick.parties` stores the ids. A new sidekick
  starts with the party of the open page. The id of a deleted party stays in the NPC and does nothing.
- A row of the list of NPCs has `sidekick: {name, level, key, parties}`. Only the DM gets this list. `levelBehind` in
  `shared/sidekick.js` compares the row with the party of the open page.
- The hint is a line below the name of the sidekick. It names the party and its average level. The button opens the dialog for one
  level more, and the dialog stores the NPC at once. The DM can choose a higher level there.
- There is no hint when the class is not in the rules data or the level is 20, because no new level is possible. There is also
  none for a party without characters.
- When the NPC has changed in another tab, the server refuses the level, and the list loads again.
