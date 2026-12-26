# A short report after a fight (M)

**Status:** needs-triage

**Category:** enhancement

**Blocked by:** `03-undo-in-the-initiative.md`

**Value:** The group remembers a fight, and the DM has a start for the recap.

**Problem:** "End the fight" removes the monsters. Nothing says how long the fight was and who was in it.

**Build:** "End the fight" offers a report: the number of rounds, the monsters that fell, and the characters that took
part. The DM can take it as the text of a new note.

**Accept when:**

- The report has only what the app knows. It does not guess who dealt the damage.
- A monster that stayed hidden is marked, so that the DM can remove it before the players read the note.
- Without a click of the DM, the app keeps nothing.

**Open points:**

1. Is a report without the damage of each character useful enough? The app does not know who dealt it.
2. Can a player keep the report in the journal of the character? Recommendation: not in the first version.

**Start:** `endFight` in `shared/initiative.js`, `client/src/pages/PartyNotes.jsx`.

## Comments

2026-12-26:

- The idea comes from a comparison with COMP/CON, the companion app of the game Lancer. Its code has the GPL and this
  repository has the MIT license. Take ideas only, and copy no code, text or picture.
