# A trash for deleted parties (M)

**Status:** done

**Category:** enhancement

**Blocked by:** `01-trash-for-characters.md`

**Value:** A DM who deletes a party by mistake does not lose its notes, encounters and treasury.

**Problem:** "Delete party" is final. A party can have the work of many months.

**Build:** A deleted party goes to the same trash for 30 days. The page "Parties" has a line "Deleted parties (1)"
with "Restore" and "Delete for good". A restored party has its settings, notes, encounters, loot, clocks and treasury,
but no members.

**Accept when:**

- Only the DM of the party sees it in the trash.
- After the deletion, the members see the party no more, as today. Their characters stay.
- A restored party has a new invite code, and in the static edition and the hosted edition a new invite link. An old
  one does not work.
- A running fight and the dice log do not come back.
- No backup has the trash.
- The confirmation says that the party stays in the trash for 30 days.

**Start:** the route `DELETE /api/parties/:id` in `server/api.js`, the trash from ticket 01,
`client/src/backend/static/table-host.js`.

## Comments

2026-12-26:

- The owner decided this together with ticket 01.

2026-12-26, decisions during the work:

- The trash keeps only what a backup file has of a party (`PARTY_CONTENT` in `server/backup-party.js`). So the invite,
  the keys of the players, the fight and the dice log are gone at the deletion, not only at the restore.
- A restored party keeps its id. The live updates of the former members end at the deletion, so nobody hears of a party
  that comes back.
- A player whose browser was off during the deletion still sees the party in the static edition and in the hosted
  edition. This player leaves it and then opens the new link. The message after a restore says so.
