# The stat block says "no entry" when the connection is lost (S)

**Status:** done

**Category:** bug

**Blocked by:** None

**Value:** The DM knows if a monster is missing or if only the connection is lost.

**Problem:** The dialog with a stat block has one message for each error: the data has no entry for this monster. This
is wrong when the connection is lost or when the server is busy. When a monster is missing, the title of the dialog is
only "Full entry".

**Build:** The dialog says that the monster is missing only when the server says so. For each other error, it shows
that the stat block did not load, with a button "Try again". The title is the name of the monster from the list.

**Accept when:**

- Without a connection, the dialog offers "Try again", and this works when the connection is back.
- A monster that is not in the data has the message of today, and its name is in the title.
- The sheet, the encounter planner and the initiative behave in the same way.

**Start:** `MonsterEntry` and `MonsterModal` in `client/src/components/MonsterStat.jsx`.

## Comments

2026-12-26:

- This finding comes from the work on ticket 01.
- Decisions of the work: The title is the name from the list, also when the stat block is there, so it does not change
  while the dialog is open. For a companion, this is its own name. The card of a companion, the Wild Shape form and the
  favorites follow the same rule. A server without data answers 503, not 404.
