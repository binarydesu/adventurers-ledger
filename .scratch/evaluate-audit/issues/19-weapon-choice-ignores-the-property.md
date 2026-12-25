# A weapon choice offers weapons that the text does not allow (S)

**Status:** done

**Category:** bug

**Blocked by:** None

**Value:** The player can choose only the weapons that the rules allow.

**Problem:** `weaponFilterOptions` reads only the categories of the filter. It ignores the properties. It also does not know a
property with "!" (not) or the type "melee weapon".

**Reproduce:** Evaluate a class with `weaponProficiencies: [{choose: {fromFilter: "type=martial weapon|property=light", count:
1}}]`.

Result: The list has all martial weapons.

**Data:** One official subclass feature has a filter with "melee weapon" and a property with "!" (5etools 2.42.0).

**Build:** Use the properties of the filter for the options too. Read "!" as not, and read "melee weapon" and "ranged weapon".

**Accept when:**

- The example offers only light martial weapons.
- A filter with a property that has "!" does not offer weapons with this property.
- A filter with "melee weapon" offers no ranged weapon.
- A filter without a property offers the same as before.
- An Answer that a character already has stays, or the sheet names it as not allowed. It does not disappear without a word.

**Start:** `weaponFilterOptions` and `readWeaponFilter` in `shared/engine/evaluate.js`.

## Comments

2026-12-25:

- This finding comes from the work on ticket 04.
- Done: one function decides for a grant and for a choice. A property with "!", "melee weapon" and "ranged weapon" count.
- An Answer from before stays in the list of its choice, as with weapon masteries.
