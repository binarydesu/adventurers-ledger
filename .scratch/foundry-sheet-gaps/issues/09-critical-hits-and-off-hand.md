# T9: Critical hits and off-hand attack (S)

**Status:** done

**Category:** enhancement

**Blocked by:** None

**Value:** After a natural 20, a player rolls the correct damage with one click.

**Build:** Add a "Critical" damage roll to the attack row. Add an off-hand line for two light weapons.

**Accept when:**
- After a natural 20, the row of that attack offers "Critical".
- A critical "1d8+3" rolls "2d8+3".
- The off-hand line adds a negative ability modifier. It adds a positive one only with Two-Weapon Fighting.

**Start:** `Sheet.jsx` (`AttacksPanel`), `evaluate.js` (`computeAttacks`), `shared/dice.js`.

**Data:** Weapon properties are present, and the attack computation reads them. We did not check the data entry
for Two-Weapon Fighting.

**Open questions:** Do you use house rules for critical damage? How must the Nick mastery appear?

## Comments

2026-12-23:

- Fixed. The row offers "Critical" until the next attack roll or until the player uses it.
