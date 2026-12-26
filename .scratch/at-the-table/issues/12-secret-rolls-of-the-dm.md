# The DM rolls in secret (M)

**Status:** done

**Category:** enhancement

**Blocked by:** None

**Value:** The DM rolls for a monster, and the players learn nothing from it.

**Problem:** All rolls of the DM go to the dice log of the party. The API can keep a roll secret, and
`docs/FEATURES.md` names secret rolls, but no page has a control for it. A click on an attack in a stat block also
shows the name of the attack to the players.

**Build:** The dice panel of the DM has a switch "Secret". It counts for all rolls of the DM in this party. A roll
from the stat block of a monster on "Initiative" and "Prepare" is secret by default, also when the switch is off. A
secret roll in the log has a button "Show to the players".

**Accept when:**

- Before a roll, the DM sees if it is secret.
- A secret roll is in no answer and in no live event for a player. Tests cover the server and the table.
- The DM can show a secret roll later. It then stands in the log of the players with its real time.
- The DM can make rolls from stat blocks open. The choice stays in this browser.
- The switch is only there for the DM of a party. A player has no such control.
- On a phone, the short message after a roll says that it was secret.
- `docs/FEATURES.md` says what the app can do.

**Start:** `roll` in `client/src/lib/app.jsx`, `client/src/components/DiceLog.jsx`,
`client/src/components/Entries.jsx` (rolls in texts), the route for rolls in `server/api.js`.

## Comments

2026-12-26:

- This finding comes from the work on ticket 01.
- Decisions of the work: The switch counts for one party and stays in this browser. While it is on, the box "Secret
  rolls" above a stat block is off and says why. The spells that open from a stat block follow its choice. "Show to
  the players" does not ask first, because the button says the result. The companions on the sheet follow the switch.
