# A trash for deleted parties (M)

**Status:** ready-for-agent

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
