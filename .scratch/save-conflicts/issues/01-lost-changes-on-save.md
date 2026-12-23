# A save can lose changes (L)

**Status:** done

**Category:** bug

**Blocked by:** None

**Value:** A player keeps each change, also when another writer changes the character at the same time.

**Problem:** The client sends the whole **Character document** (`PUT`) or the whole play state (`PATCH`). The save
queue is part of the hook `useCharacter` (`client/src/lib/character.js`). No test calls this hook.

- **Fault A:** A full save can overwrite a change on the server. `load` takes the new version but keeps the waiting
  data. `flush` then sends the old data with the new version, and the server accepts it. The screen keeps the data
  from `load`, so it does not match the server. The app shows no message.
- **Fault B:** A full save fails with a network error, and the player changed the play state while it ran. The order
  of the two requests decides what gets lost. In both orders, the app removes the "not saved" mark and shows no
  message.
  - **B1:** The full save fails before the play-state save starts. The hook does not put the full save back, because
    a newer save waits. That save has only the play state. The full change does not reach the server. A later full
    save repairs this.
  - **B2:** The play-state save succeeds while the full save still runs. Then the full save fails, and the hook puts
    it back. The second send has the old document with the new version, and the server accepts it. The server loses
    the new play state.
- `PATCH /api/characters/:id/state` checks no version and replaces the whole play state. We found this in the code
  and did not test it.

**Reproduce:** The code of `useCharacter` ran without changes. A stub replaced React. A server in memory used the
version rules of `server/api.js`. We did not use a browser.

Fault A:

1. Load a character.
2. Add a journal entry. The save waits 700 ms.
3. During this time, add coins on the server and raise the version. The split of the party treasury does this.
4. Call `reload`. The sheet does this for a party event when no save runs (`Sheet.jsx` line 536).
5. Wait for the save.

Result: The server has the journal entry, but not the coins. The screen shows the coins, but not the journal entry.

Fault B:

1. Change the inventory. The full save starts after 700 ms.
2. Change the hit points while it runs. The play-state save starts after 350 ms.
3. Let the full save fail with a network error.

Result of B1, where the full save fails within these 350 ms: The server has the new hit points, but not the
inventory change. The screen shows both.

Result of B2, where the full save fails after the play-state save: After the second send, the server has the
inventory change and the old hit points. The screen shows the new hit points.

**Build:** The newest value of each field wins.

Client:

- The client sends only the changed fields, not the whole document.
- Each changed field has the old value, the new value and the age of the change.
- The client sends an age, not a clock time, because the clock of a device can be wrong.
- The save queue keeps the newest value of each field until the server confirms it.
- A field can change again before the server confirms it. The queue then keeps the first old value.

Server:

- The server calculates the time of a change from its own clock and the age.
- The server stores the time of the last change of each field.
- A change from the party treasury also gets a time.

For each field of a request, the server uses the first rule that fits:

1. The new value is already there. The server changes nothing.
2. The change is older than the stored time of the field. The server keeps its value.
3. The server takes the new value. If it overwrites a value that is not the old value, it tells the sender. The
   message names the field, the lost value and the new value.

Lists:

- Each entry of a list with ids is a separate field. Examples are the inventory, the journal and the companions.
- The server keeps the time of a deletion. A late change then does not bring the entry back.

The merge is a pure function in `shared/`. It needs no game data, so the server does not run the rules engine.

**Access:** The new route must keep the access rules of today.

- A field name from a client is untrusted input. The server accepts only names from a fixed list.
- The game master can change only fields of the play state.
- Only the owner gets the journal in an answer of the server.

**Accept when:**

- In the case of Fault A, the server has the coins and the journal entry.
- In the cases B1 and B2, the server gets the inventory change and the new hit points when the network works again.
- The player and the game master change different fields at the same time. The server keeps both changes.
- Both set one field to the same value. The change counts once.
- Both set one field to different values. The newer value wins, in each order of arrival.
- The server overwrites a value that the sender did not know. The sender gets a message.
- A device with a wrong clock does not win because of its clock.
- A change that waited while the device was offline does not overwrite a newer change.
- A late change does not bring back a deleted entry.
- A second send of a change does not alter the result, if nobody changed the field between the two sends.
- Unit tests check the merge without a browser.
- Server tests check the three access rules.

**Known limits:**

- Two different changes of one field do not add up. For example, the player enters 7 damage and the game master
  enters 5 other damage. Only one of the two counts.
- A player can change a coin field before a party split reaches the client. If the change of the player is newer,
  it removes the coins of the split. The player gets a message.
- The calculated time of a change is too late by the transfer time of the request. A slow second send can then
  overwrite a newer change of another writer. The server sends its message in this case.

**Open points:**

1. What is one field? For example, are current and temporary hit points one field or two? The list of class levels
   has no ids, so it is probably one field.
2. How does the merge keep the order of list entries? `unpackEntry` puts the contents where the pack was.
3. Who makes the party summary? Today the client calculates it and sends it with each save. After a merge, the
   summary of the sender can miss the changes of other writers. The party treasury does not change the summary.
4. Does a sender get a message when the server keeps a newer value (rule 2)? Proposal: yes. Does the other writer
   also get a message?
5. A lost answer can cause a wrong message. The server then has a value that the same client sent. The old value
   of the next request is still the value before it. Proposal: the server also stores the sender of each field.
6. Where does the server store the times, also those of deletions, and for how long? A restore builds each record
   again, field by field (`server/backup.js` line 318).
7. What happens when the merged document does not pass `validateCharacter`?
8. What happens to the routes `PUT` and `PATCH`, to the `PUT` in `GiveItem.jsx` and to a tab that stays open during
   a server update?
9. Which rate limit fits the new route? Today `PUT` allows 60 requests per minute, and `PATCH` allows 240.

**Not part of this ticket:** `server/store.js` only logs a write error (line 65). The request still succeeds. The
queue then drops a change that the server did not store.

**Start:** `client/src/lib/character.js` (`load`, `flush`, `update`, `computeSummary`),
`client/src/pages/Sheet.jsx` line 536, `server/api.js` (`getChar`, the `GET` route that removes the journal, the
routes `PUT` and `PATCH`), `server/treasury.js` (`commit`) and `shared/character.js` (`validateCharacter`). Some
browser tests in `test/e2e/flows.spec.js` wait for `PUT` or `PATCH` requests. The line numbers are for commit
`52891cd`.

## Comments

2026-11-30:

- This ticket comes from an architecture review.
- The owner first chose another design: the client sends named changes, and the server runs the rules engine in its
  own process. The owner then stopped this design and proposed time stamps. Do not use the first design again
  without the owner.
- The owner agreed to a time for each field and to an age in place of a clock time. The owner also agreed to the
  old value with a message, and to the rules for lists and deletions.
- The review added the rule about the first old value, and the parts "Access", "Accept when", "Known limits" and
  "Open points". The owner has not checked them.
- `evaluate` already ignores a stored **Answer** that no longer fits, for **Choices** (`choose`) and for **Pools**
  (`poolValue`).
- The probes for faults A and B are not in the repository. The first probe of fault B hit two timers in the same
  millisecond. B1 and B2 then ran three times each, with 150 ms or more between the timers.

2026-12-23:

- Fixed. The merge is in `shared/character-fields.js`, the queue is in `client/src/lib/save-queue.js`, and the route is `PATCH /api/characters/:id`. Both faults have a test in `test/unit/save-merge.test.js`. The access rules have tests in `test/server/save.test.js`. A browser test uses two windows.
- The owner told the agent to decide the open points without questions. The decisions follow. The owner has not checked them.
- Point 1: current and temporary hit points are two fields. The death saves, the class levels and the ability scores are one field each. Each spell slot level, coin, condition and answer is a field.
- Point 2: the order of a list is a field of its own. A new entry of another writer stays behind the entry before it. A conflict of the order gives no message.
- Point 3: the client makes the summary. After an answer with changes of others, it calculates the summary again and sends it when it differs.
- Point 4: the sender gets a message for rule 2 too. The other writer gets no message.
- Point 5: the server stores the sender of each field. A sender gets no message about its own earlier value, and rule 2 does not count between two saves of one sender.
- Point 6: the times are in the character file, next to the data. The server keeps them for 30 days. A backup does not have them. A change that is older than 30 days counts only if the value is still the old one.
- Point 7: the server refuses the whole save, and nothing changes. The client keeps the changes and sends them again with the next change.
- Point 8: `PUT` and `PATCH .../state` stay for tabs that are open during an update. They give their changes a time. `GiveItem.jsx` uses the new route.
- Point 9: 240 requests per minute.
- Limit: the calculated time includes the transfer time. A fast change right after a slow one can then count as the older one. The sender gets a message.
