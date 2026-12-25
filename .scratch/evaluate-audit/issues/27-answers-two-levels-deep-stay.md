# Old Answers two levels deep stay after a new background (S)

**Status:** done

**Category:** bug

**Blocked by:** None

**Value:** After a change of the species, the background or the class, no old Answer comes back.

**Problem:** `pick` deletes each Answer that came from the old pick. `rootOf` finds this pick only one step back. An
option that comes from a feat, which comes from the background, has two steps. Its Answers stay in the character.

**Build:** Follow `origin.from` to the first origin.

**Accept when:**

- A background gives a feat, the feat opens a Pool, and the option in it has a Choice. After a change of the
  background, the Pool and the Choice have no stored Answer.
- Answers of another class stay.
- An origin that contains itself does not cause an endless loop.

**Start:** `rootOf` and `ownsDecision` in `shared/engine/decisions.js`.

## Comments

2026-12-25:

- This finding comes from reading the code. Reproduce it first.
- The old Answers have no effect while nothing opens their Decision. They count again when the same feat comes back.
- This finding comes from the work on ticket 15.
- Done: the fault occurred as described, for the species, the background and the class.
- Official data has it too: a feat that an invocation gives kept its Answers after a new class.
