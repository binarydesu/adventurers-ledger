# An always prepared spell takes a place (S)

**Status:** done

**Category:** bug

**Blocked by:** None

**Value:** A player can use each place for a prepared spell.

**Problem:** A player prepares a spell. Later, a subclass makes the same spell always prepared. The spell still
counts against the limit of prepared spells. The spellbook dialog has no switch for an always prepared spell. So the
player cannot free the place there.

**Reproduce:** Use a copy of the synthetic fixtures.

1. Build a Priest 3 without a subclass, and prepare "Long Prayer". The dialog shows 1 of 6.
2. Give the subclass "Dawn" this spell as always prepared at level 3. Choose the subclass.

Result: The dialog still shows 1 of 6. The row has `prepared: true` and `always: "Dawn"`. `togglePrepared` refuses
each change of this row.

A test with a local 5etools copy shows the same for a 2024 Cleric 3 with Bless and the Life Domain.

**Build:** An always prepared spell does not count against the limit.

**Accept when:**

- In the case above, the dialog shows 0 of 6.
- The builder and the dialog show the same number.
- Without the subclass, the spell counts again, or the player can prepare it again.
- A unit test covers the case.

**Open points:**

1. Does the engine ignore the old answer, or does the app remove it? Proposal: the engine ignores it. Then no answer
   gets lost when the player changes the subclass back.
2. Can the player remove the spell in the builder today? We did not test this.

**Start:** `shared/engine/evaluate.js` (the pool "prepared" and `alwaysPrepared`, line 1699) and
`shared/engine/spell-list.js` (`preparableSpells` and `togglePrepared`). The line numbers are for commit `52891cd`.

## Comments

2026-12-23:

- This ticket comes from a code review of the commits after `6717de8` up to `52891cd`.
- The probe is not in the repository.
- Done as proposed. The engine ignores the old answer. The options of the Pool do not have the always prepared spells, so the builder does not offer them.
- The same rule applies to a spell that a species or a feat keeps prepared.
- The next change in the list drops the old answer from the Character document.
