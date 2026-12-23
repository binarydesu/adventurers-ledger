# A hit die can heal 0 hit points with the 2024 rules (S)

**Status:** done

**Category:** bug

**Blocked by:** None

**Value:** Each spent hit die heals, as the 2024 rules say.

**Problem:** The 2024 rules give at least 1 hit point for each spent hit die. The rest dialog and `restState` use at
least 0. This happens only with a negative Constitution modifier. The ticket T3 in the backlog asked for "at least
0", so the code follows its ticket.

**Reproduce:** Use a 2024 character with Constitution 8. Roll a 1 on a hit die in the short rest dialog. The total
is 0, and the hit points do not change. We found this in the code. The rule text comes from the local 5etools copy.

**Build:** The minimum follows the ruleset of the character.

**Accept when:**

- A 2024 character gets at least 1 hit point for each spent hit die.
- A 2014 character gets at least 0, as before.
- The dialog shows the same number that the rest adds.
- A unit test covers both rulesets.

**Open points:**

1. Is 0 correct for the 2014 rules? The local copy has no text for a minimum there.

**Start:** `shared/engine/rest.js` (`restState`, line 63) and `client/src/components/RestDialog.jsx` (line 37). Both
places set the minimum now. One place is enough. The line numbers are for commit `52891cd`.

## Comments

2026-12-23:

- This ticket comes from a code review of the commits after `6717de8` up to `52891cd`.
- The probe is not in the repository.
- Done. `hitDieHeal` in `rest.js` is the only place with the minimum. 2014 keeps 0, because the local copy names no minimum.
