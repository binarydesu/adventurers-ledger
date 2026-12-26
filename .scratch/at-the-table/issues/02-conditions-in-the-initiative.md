# Conditions of monsters in the initiative (M)

**Status:** done

**Category:** enhancement

**Blocked by:** None

**Value:** The DM and the players see which monster is prone or poisoned.

**Problem:** Each combatant has a list `conditions`. The server checks it and sends it to the players. No page shows it
or changes it.

**Build:** The row of the DM shows the conditions of a combatant as small labels. A button opens the list of conditions
of the rules of the party. The DM sets them for monsters and for players without a character in the app. For a character
of the app, the row shows the conditions of the sheet, and the DM does not change them there. The list of the players
shows the labels too.

**Accept when:**

- The DM sets and removes a condition with the mouse, the keyboard and on a phone.
- A label opens the rule of the condition.
- The players see the conditions of a visible monster at once. They see nothing of a hidden one.
- The conditions of a character are those of the sheet, and there is no second list for them.
- Two DM tabs that change different monsters at the same time lose nothing.
- A party with the 2014 rules has the conditions of 2014, and a homebrew condition is in the list too.

**Start:** `CombatantRow` and `PlayerView` in `client/src/pages/Initiative.jsx`, the conditions box in
`client/src/pages/Sheet.jsx` (list of conditions for a ruleset), `validateInitiative` in `server/api.js`.

## Comments

2026-12-26:

- The idea comes from a comparison with COMP/CON, the companion app of the game Lancer. Its code has the GPL and this
  repository has the MIT license. Take ideas only, and copy no code, text or picture.

2026-12-26, implementation:

- The sheet and the initiative use the same list (`shared/engine/conditions.js`). See also
  `.scratch/play-state/issues/05-homebrew-conditions.md`.
- A combatant stores the key of a condition, as the sheet does. The limits are those of the sheet.
- The server removes conditions from a combatant with a character of the app.
- "Exhaustion" is a label without a level for a monster. For a character, the label has the level of the sheet.
