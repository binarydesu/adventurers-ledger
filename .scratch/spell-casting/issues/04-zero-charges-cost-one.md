# A spell for 0 charges costs one charge (S)

**Status:** done

**Category:** bug

**Blocked by:** None

**Value:** A player keeps the charges of a staff when a spell is free.

**Problem:** Some items give a spell for 0 charges. `parseAttachedSpells` reads the number with
`parseInt(amount, 10) || 1`, so 0 becomes 1. The Spells tab then shows "1 charge". This error is older than the
"Cast" button. Since that button exists, a cast also spends the charge.

**Reproduce:** Call `parseAttachedSpells({charges: {0: ["bolt|tst"]}})`. The usage has the count 1.

**Data:** Measured on 2026-12-23 with one local 5etools copy. 5 items have spells for 0 charges, for example the
2024 Staff of the Magi. For its Detect Magic, `castChoices` offers a cast for 1 charge.

**Build:** A spell for 0 charges is free.

**Accept when:**

- A spell for 0 charges spends no charge, also when the item is empty.
- The Spells tab does not show "1 charge" for it.
- An amount that is no number still counts as 1.
- A unit test covers the amounts 0, 1 and a text.

**Open points:**

1. Which text does the Spells tab show? Proposal: the text of the usage "will".
2. A cantrip of an item is always free in `castChoices` (line 40), also when the data gives it a cost. The local copy
   has one item that gives a cantrip for 1 charge. Must the cast spend this charge? Proposal: yes.

**Start:** `shared/engine/spell-list.js` (`parseAttachedSpells`, line 77) and `shared/engine/casting.js`
(`castChoices`, lines 40 and 57). The line numbers are for commit `d05a089`.

## Comments

2026-12-23:

- This ticket comes from a code review of the commits after `9890d45` up to `d05a089`.
- The probe is not in the repository.
- Done as proposed. 0 charges read as "at will", and a cantrip of an item spends the charge that the data names.
