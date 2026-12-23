# A higher slot raises both damage types (S)

**Status:** done

**Category:** bug

**Blocked by:** None

**Value:** A player rolls the correct damage after a cast with a higher slot.

**Problem:** Some spells have two damage types with the same dice. With a higher slot, only one of them grows, and
the player chooses which one. `spellRolls` compares only the dice. So it raises both rolls.

**Reproduce:** Call `spellRolls` with slot level 2 for this spell:

```js
{
	name: "X", level: 1,
	entries: ["It takes {@damage 1d6} fire damage and {@damage 1d6} cold damage."],
	entriesHigherLevel: ["The fire damage or the cold damage (your choice) increases by {@scaledamage 1d6|1-9|1d6}."],
}
```

Result: The rolls are 2d6 fire and 2d6 cold. Correct is 2d6 for one type and 1d6 for the other type.

**Data:** Measured on 2026-12-23 with one local 5etools copy. Two spells have this fault: the 2014 Flame Strike and
the 2024 Hunger of Hadar. A text search found 10 spells where more than one roll grows and the text for higher
levels has "or" or "your choice". For some of the other 8, more than one roll can be correct. We did not check them.

**Build:** The dialog raises only one of the two rolls, and the player chooses which one.

**Accept when:**

- For the spell above, the dialog does not offer 2d6 fire and 2d6 cold together without a choice.
- A spell that raises both types by its text still raises both.
- A unit test covers both cases.

**Open points:**

1. How does the dialog show the choice? Proposal: one button for each type with the higher dice, and one with the
   base dice. The smaller option is the base dice for both, with the text for higher levels below.
2. Which of the other 8 spells need the same change?

**Start:** `shared/engine/casting.js` (`scaleRules` and `spellRolls`, line 222) and
`client/src/components/CastDialog.jsx`. The line numbers are for commit `d05a089`.

## Comments

2026-12-23:

- This ticket comes from a code review of the commits after `9890d45` up to `d05a089`.
- The probe is not in the repository.
- Done as proposed, with one button for each type with the higher dice and one with the base dice.
- The rule needs "or" and "your choice" before the dice in one sentence. We read the texts of all 16 spells of the local copy where more than one roll grows. Only Flame Strike (2014) and Hunger of Hadar (2024) let the player choose. The other 14 raise each roll.
