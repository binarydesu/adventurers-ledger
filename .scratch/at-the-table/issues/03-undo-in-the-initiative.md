# Undo the last step in the initiative (M)

**Status:** done

**Category:** enhancement

**Blocked by:** None

**Value:** A wrong number or a wrong click in a fight costs one click.

**Problem:** The page can only go back one turn. A wrong damage number, a removed monster or "End the fight" is final.
Only a rest has an undo.

**Build:** The page of the DM keeps the last 30 steps of this browser tab, each with a short name, for example "Goblin
2: 7 damage". A button "Undo" names the step that it takes back. The undo of a step takes back only what this step
changed. `mergeInitiative` can do this: the base is the list after the step, the own list is the one before it, and the
other list is the one of now.

**Accept when:**

- The undo takes back damage, healing, a removed combatant, a move, a turn, "Sort" and "End the fight".
- A value that a player sent after the step stays.
- The name of the step is on the button or in its tooltip, and a screen reader reads it.
- The button is not active when there is no step.
- Unit tests cover the steps, and also a step with a change of a player after it.

**Start:** `change` of `client/src/pages/Initiative.jsx`, `client/src/lib/init-sync.js`, `mergeInitiative` in
`shared/initiative.js`.

## Comments

2026-12-26:

- The idea comes from a comparison with COMP/CON, the companion app of the game Lancer. Its code has the GPL and this
  repository has the MIT license. Take ideas only, and copy no code, text or picture.

2026-12-26, implementation:

- `undoStep` in `shared/initiative.js` uses `mergeInitiative` and adds two rules. A value that somebody changed after
  the step stays. A figure comes back to its old place in the list.
- The steps are in the memory of the browser tab, for each party. They stay when the DM opens another page of the app. A
  reload of the browser tab removes them.
- There is no "Redo".
- "Empty the list" still asks first, because the undo is gone after a reload.
