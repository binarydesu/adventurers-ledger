# The prepare switch writes a Pool answer itself (S)

**Status:** done

**Category:** enhancement

**Blocked by:** None

**Value:** One module writes all answers, so a rule for answers needs only one change.

**Problem:** `docs/ARCHITECTURE.md` says that `decisions.js` is the only module that writes the answers to Choices
and Pools. `togglePrepared` writes to `char.pools` itself. A search found no other module that does this.

**Build:** `togglePrepared` checks its own rules and then calls `answer` from `shared/engine/decisions.js`.

**Accept when:**

- No module other than `decisions.js` writes to `char.pools` while the app runs.
- The switch in the spellbook dialog works as before, also at the limit.
- The tests of `togglePrepared` pass.

**Open points:**

1. `answer` needs the data index and the source policy. `togglePrepared` does not get them now, so its caller in
   `SpellsTab.jsx` must give them.
2. `answer` runs the rules engine two times, and the sheet runs it again after the change. Check the speed of the
   switch with a long spell list.

**Related:** `06-always-prepared-spell-takes-a-place.md` changes the same function.

**Start:** `shared/engine/spell-list.js` (`togglePrepared`, line 234), `shared/engine/decisions.js` (`answer`) and
`client/src/components/SpellsTab.jsx`. The line numbers are for commit `52891cd`.

## Comments

2026-12-23:

- This ticket comes from a code review of the commits after `6717de8` up to `52891cd`.
- The probe is not in the repository.
- Done. `togglePrepared` is now in `decisions.js` and calls `answer`.
