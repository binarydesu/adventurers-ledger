# "Undo the rest" stays after some changes (S)

**Status:** done

**Category:** bug

**Blocked by:** None

**Value:** The player knows when "Undo the rest" is there.

**Problem:** The changelog says that "Undo the rest" goes away when the player changes the sheet. The sheet compares
only the play state (`samePlayState`). A change of coins, of prepared spells or of the inventory does not change the
play state. So the button stays.

A click then restores only the play state. The coins and the spells do not change.

We found this in the code and did not test it in a browser.

**Build:** Correct the changelog, or hide the button after each change.

**Accept when:**

- The changelog and the sheet agree.

**Open points:**

1. Which of the two is correct? Proposal: correct the changelog. An undo after a change of coins does no harm, and it
   is still useful.

**Start:** `client/src/pages/Sheet.jsx` (line 582), `shared/engine/rest.js` (`samePlayState`) and `CHANGELOG.md`
(line 18). The line numbers are for commit `d05a089`.

## Comments

2026-12-23:

- This ticket comes from a code review of the commits after `9890d45` up to `d05a089`.
- The probe is not in the repository.
- Done as proposed: the changelog now says when the button goes away.
