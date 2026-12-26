# Mark the action, bonus action and reaction as used (M)

**Status:** done

**Category:** enhancement

**Blocked by:** None

**Value:** A player sees what is still possible in this turn, and does not forget the reaction.

**Problem:** The box "Actions" on the sheet lists what a character can do. It does not show what the character did in
this turn.

**Build:** The box gets three switches: action, bonus action and reaction. The player sets them. "New turn" clears all
three. When the fight of the party reaches the turn of this character, the app clears them by itself. The state stays in
the browser tab, as the undo of a rest does. It is not a part of the character document.

**Accept when:**

- The three switches work with the mouse, the keyboard and on a phone.
- They clear at the start of the own turn when a fight runs, and with "New turn" at any time.
- Without a party or without a fight, only the button clears them.
- A used action does not lock a row. The player can still use it, for example with Action Surge.
- Somebody who only reads the sheet does not see the switches.

**Start:** `client/src/components/ActionsPanel.jsx`, `useRestUndo` and the live events in `client/src/pages/Sheet.jsx`.

## Comments

2026-12-26:

- The idea comes from a comparison with COMP/CON, the companion app of the game Lancer. Its code has the GPL and this
  repository has the MIT license. Take ideas only, and copy no code, text or picture.
- The switches show only on the sheet of the owner. The DM can change the state of a character, but these switches are in
  the browser tab of the player, so the DM would see something else than the player.
- The app remembers the round of the last own turn, not only the event. So a sheet that opens after the own turn began is
  also right. When the DM goes back before the turn of the character, the switches clear too.
- After the end of a fight, the switches stay until the next own turn or "New turn".
