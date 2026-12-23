# Removed companions block the hit points of new companions (S)

**Status:** done

**Category:** bug

**Blocked by:** None

**Value:** A player can track the hit points of each companion, also after many short-lived companions.

**Problem:** The play state stores the hit points of a companion in `state.companionHp`. The key is the id of the
companion. When the player removes a companion, the app removes only the companion. Its hit points stay.

Each new companion gets a new id. `validateState` accepts at most 12 keys, and it also counts the keys of removed
companions. Then:

- The server refuses the next hit point change of a new companion: `400 too many companions (state.companionHp)`.
- The same tab keeps the refused state. Each later save from this tab fails too, also a change of the coins. A
  reload loses these changes. We read this in `client/src/lib/character.js` and did not test it in a browser.
- After a reload, other changes save again. The hit points of the new companion still do not save.
- We found no function in the app that removes an old entry.

Only a companion with changed hit points leaves an entry.

**Reproduce:** A test server with the synthetic fixtures, through the HTTP routes.

1. Add a companion (`PUT`).
2. Damage it (`PATCH` of the state).
3. Remove it (`PUT`).
4. Do steps 1 to 3 for 12 companions in total.
5. Add one more companion and damage it.

Result: Step 5 fails with status 400. A later `PUT` with the same play state and new coins also fails. After a new
load, a coin change saves, but the damage still fails.

**Build:** The removal of a companion also removes its hit points. A document with old entries saves again.

**Accept when:**

- After the removal of a companion, `state.companionHp` has no entry for it.
- A document with 12 old entries saves the hit points of a new companion.
- The hit points of each present companion do not change.
- A server test covers the case.

**Open points:**

1. Where does the cleanup run? `validateCharacter` knows the companions, so it can also repair old documents. The
   limit check in `validateState` must then run after the cleanup, else an old document stays refused.
2. `PATCH` checks only the play state and does not know the companions. What does this route do with old entries?

**Start:** `client/src/components/Companions.jsx` (line 247 removes, line 283 adds), `shared/character.js`
(`validateState`, line 392, and `validateCharacter`) and `shared/engine/companions.js` (`changeCompanionHp`). The
line numbers are for commit `52891cd`.

**Related:** `.scratch/save-conflicts/issues/01-lost-changes-on-save.md` changes how the app saves. A removal of a
companion must then also remove the field of its hit points.

## Comments

2026-12-23:

- Done. `pruneState` in `shared/character.js` removes the old entries with each full save and each full change in the client.
- `PATCH` removes old entries only above the limit. Below it, an unknown entry can belong to a companion whose save is on the way.
