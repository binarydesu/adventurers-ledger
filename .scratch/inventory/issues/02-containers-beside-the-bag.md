# The changelog is wrong about packs with two containers (S)

**Status:** done

**Category:** bug

**Blocked by:** None

**Value:** The player knows what "Unpack" does.

**Problem:** The changelog says that the backpack or chest becomes a bag "with everything else inside". A second
container of a pack does not go into the bag. It stands beside it, because a bag never goes into a bag. The code does
this on purpose, and a comment in `unpackEntry` says so.

**Data:** Measured on 2026-12-23 with one local 5etools copy. 3 of 19 packs have more than one container: the
Diplomat's Pack (2014 and 2024) and the Monster Hunter's Pack.

**Build:** Correct the sentence in the changelog.

**Accept when:**

- The changelog says that a second container stands beside the bag.

**Open points:**

1. Must a map case go into the chest, because it is small? This needs an exception to the rule "a bag never goes into
   a bag". Proposal: no.

**Start:** `CHANGELOG.md` (line 13) and `shared/engine/packs.js` (`unpackEntry`). The line number is for commit
`52891cd`.

## Comments

2026-12-23:

- This ticket comes from a code review of the commits after `6717de8` up to `52891cd`.
- The probe is not in the repository.
- Done as proposed: the changelog names the second container.
