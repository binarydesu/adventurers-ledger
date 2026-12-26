# Save a fight as a note (M)

**Status:** done

**Category:** enhancement

**Blocked by:** None

**Value:** The group remembers a fight, and the DM has a start for the recap.

**Problem:** "End the fight" removes the monsters. Nothing says how long the fight was and who was in it.

**Build:** "End the fight" asks first and offers "Save as a note". This opens a new hidden note with the number of
rounds, the characters, and the monsters as "defeated", "not defeated" or "removed". The DM changes the text and saves
it.

**Accept when:**

- A monster with 0 hit points is defeated. One that the DM removed during the fight is "removed". All others are not
  defeated.
- A monster without hit points in the app is "not defeated", and the DM can change it.
- The note does not say who dealt the damage.
- The note is hidden until the DM shows it.
- A monster that stayed hidden has a mark in the text, so that the DM can delete it.
- Without a click on "Save as a note", the app keeps nothing.
- A player gets no list of the removed monsters.

**Notes:**

- The initiative must remember the names of the removed monsters until the end of the fight. `mergeInitiative` must
  know this list too.

**Start:** `endFight` and `removeCombatant` in `shared/initiative.js`, `validateInitiative` and `redactInitiative` in
`server/api.js`, `client/src/pages/PartyNotes.jsx`.

## Comments

2026-12-26:

- The idea comes from a comparison with COMP/CON, the companion app of the game Lancer. Its code has the GPL and this
  repository has the MIT license. Take ideas only, and copy no code, text or picture.
- The owner decided the open points.

2026-12-26, implementation:

- The removed monsters are in the list `removed` of the initiative: id, name, `hidden` and `defeated`. Only a running
  fight has the list, and it has at most 100 entries.
- A monster that has 0 hit points when the DM removes it counts as defeated.
- A monster that waits for a later round and did not arrive is not in the note.
- "Save as a note" ends the fight too. The text stays in the memory of the browser tab until the DM saves the note.
- "Save as a note" is off while the server does not answer, because the page "Notes" cannot open then.
