# Monsters that arrive in a later round (M)

**Status:** ready-for-agent

**Category:** enhancement

**Blocked by:** None

**Value:** The DM plans a second wave and does not forget it in the fight.

**Problem:** The planner advises to let some monsters arrive later. Neither the planner nor the initiative has a way to
do it. The DM adds them by hand in the middle of the fight.

**Build:** A line of monsters in an encounter has an optional field "Arrives in round". "Show to players in initiative"
sends these monsters too, but they wait. They have no turn, and only the DM sees them, in a part "Later" below the list.
At the start of their round, the app tells the DM and offers "Add now". The DM can also add them earlier or later.

**Accept when:**

- A waiting monster has no turn and is in no answer to a player.
- The turn order and the round number stay right when waiting monsters join.
- At the start of the round, the DM sees the message once. Nothing joins without a click.
- The difficulty counts all monsters, and says so when some of them arrive later.
- Old encounters and old lists load without a change.
- "End the fight" also removes the waiting monsters.

**Start:** `parseEncounter` in `shared/encounter-plan.js`, `toInitiative` in `client/src/components/Encounters.jsx`,
`shared/initiative.js`, `redactInitiative` and `validateInitiative` in `server/api.js`.

## Comments

2026-12-26:

- The idea comes from a comparison with COMP/CON, the companion app of the game Lancer. Its code has the GPL and this
  repository has the MIT license. Take ideas only, and copy no code, text or picture.
