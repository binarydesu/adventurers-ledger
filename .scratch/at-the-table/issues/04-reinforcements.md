# Monsters that arrive in a later round (M)

**Status:** done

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

2026-12-26, implementation:

- The waiting monsters are in the list `waiting` of the initiative, with `arrives` (the round) and `told` (the DM saw the
  message). `mergeInitiative` and `undoStep` know the list.
- The part "Later" has one line for all monsters of one kind that arrive together.
- "Not now" closes the message. It comes again only when the DM gives the monster another round.
- A message that the DM does not answer stays, also in the next round.
- An encounter has each monster once. So one kind of monster arrives in one round, and the DM cannot split it.
- The limit of 60 figures counts the waiting monsters too.
