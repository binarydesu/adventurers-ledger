# Free uses of granted spells have wrong counters (M)

**Status:** done

**Category:** bug

**Blocked by:** `.scratch/counters/issues/03-link-to-spells-and-features.md`

**Value:** The player can mark each free use of a spell, and not more than that.

**Problem:** There are two faults. First, the id of a counter has only the spell. When two origins give the same
spell, the second counter is lost. Second, the data marks uses for each spell with an "e", such as "1e". Without the
"e", all spells of the list share the uses. The engine stores this as `each`, but `computeResources` ignores it.

**Reproduce:** A species with `innate: {1: {daily: {"1": ["spark|tst", "light|tst"]}}}` and a feat with `daily: {"1e":
["spark|tst"]}`.

Result: One counter for Spark and one for Light, both from the species. Correct is one shared counter for the species
and one for the feat.

**Build:** Follow `docs/adr/0003-ids-of-counters.md`: the first origin keeps the old id, and each further origin gets an
id with its origin. Make one counter for a list with shared uses. It keeps the id of the first spell.

The names of counters:

- When two counters have the same name, each name has the origin: "Spark (Sprite)" and "Spark (Gift)".
- A counter for a list names its spells: "Spark / Light".

**Accept when:**

- The example has two counters, and each one names its origin.
- A cast from the sheet takes the use from the counter of the chosen origin.
- Spent uses of a character with only one origin stay after the update.
- A rest gives the uses back.
- The names are as above. A character with one origin for each spell sees no change.

**Start:** `computeResources` (shared/engine/evaluate.js, line 2208), `actions.js` (line 217) and `casting.js` (line
63) in `shared/engine`. Both files build the same id. The line numbers are for commit `a77d2c8`.

## Comments

2026-12-25:

- This ticket comes from a review of all of `shared/engine/evaluate.js`.
- The probe used synthetic data and is not in the repository. Nobody checked this with real data yet.
- The owner decided about the ids and the names on 2026-12-25. The code is in `shared/engine/counters.js` then.
- `freeUseGroups` in `counters.js` makes the counters. The names have the origin when two origins give a spell of the
  same name. A list with more than four spells names the first four.
- With a 5etools copy, only one subclass of two classes has a list with shared uses. 679 random characters with one
  origin for each spell have the same counters as before.
