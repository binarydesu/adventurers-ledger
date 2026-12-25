# Immunities that stand only in the text are missing (S)

**Status:** done

**Category:** enhancement

**Blocked by:** None

**Value:** The sheet shows the immunities that a class feature always gives.

**Problem:** `fixedValues` reads resistances, senses and speeds from the text of a class feature. It does not read
immunities to damage and to conditions.

**Data:** At least 5 official features have a sentence about an immunity, and some of them have a condition. A search
with a wider pattern can find more.

**Build:** Read immunities with the same rules: only complete sentences, and nothing with a condition, a time, an
action or a choice.

**Accept when:**

- A synthetic feature with an immunity to damage and one with an immunity to a condition change the sheet.
- A sentence with a condition changes nothing.
- An immunity that the sheet already has does not count twice.
- Someone reads each official feature that gives a value now, and none is wrong.

**Start:** `fixedValues` in `shared/engine/text-grants.js`, `applyFixedValues` in `shared/engine/evaluate.js`, and
`test/unit/feature-values.test.js`.

## Comments

2026-12-25:

- Checked with a local 5etools copy, version 2.42.0.
- This finding comes from the work on ticket 02.
- Fixed. 14 official features give an immunity now. A person read each of them, and `test/realdata` has the list.
- "Immune to poison" without the word "damage" gives the damage type and the condition.
