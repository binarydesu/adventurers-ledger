# Templates that change an NPC in one step (M)

**Status:** wontfix

**Category:** enhancement

**Blocked by:** `10-own-npcs-of-the-dm.md`

**Value:** The DM makes a leader or a weak follower from a normal monster in a few seconds.

**Problem:** To make a monster stronger or weaker, the DM must change the hit points, the attacks and the damage one by
one.

**Build:** The form of an NPC has a few templates, for example "Leader", "Follower" and "Tough". A template changes
several values, and the form shows the old and the new value of each one before the DM takes it.

**Accept when:**

- The DM sees each change before it counts, and can take it back.
- A template never overwrites a value that the DM typed.
- The names, texts and numbers of the templates are from this project and not from a book.

**Open points:**

1. Which templates, and with which numbers? The owner decides.
2. Does a template change the challenge rating? Recommendation: the app says that the rating does not fit any more, and
   the DM sets a new one. The table for a rating is game content, so the app cannot ship it.

**Start:** the form from `10-own-npcs-of-the-dm.md`.

## Comments

2026-12-26:

- The owner asked for this after a comparison with COMP/CON, the companion app of the game Lancer. Its code has the GPL
  and this repository has the MIT license. Take ideas only, and copy no code, text or picture.

2026-12-26, decisions of the owner, round 1:

- No templates with roles such as "Leader". The DM chooses a target challenge rating, sees the old and the new values side
  by side, and takes what fits. This replaces the part "Build" and both open points.
- Open point 2 was wrong: the 5etools data has a table with values for each challenge rating (`data/msbcr.json`).
- A check with the data of version 2.42.0 shows that this table does not fit the monsters of the books. At challenge
  rating 3 the table has 101 to 115 hit points, and the monsters have about 60 on average, in both rules versions. The
  source of the values is open again.

2026-12-26, decisions of the owner, round 2:

- The values for a target challenge rating come from the monsters in the data of the operator, for the rules version
  of the NPC. The app does not use the table.
- The app uses the ratio of the averages of the two challenge ratings, so a tough monster stays tough. For an NPC from
  an empty form, the app suggests the average.

2026-12-26, replaced:

- The work is in `.scratch/npcs/`, with a spec and eight tickets. Do not use this ticket.
