# An item hides the ritual of a spellbook (S)

**Status:** done

**Category:** bug

**Blocked by:** None

**Value:** A wizard casts each ritual of the spellbook, also with a magic item that gives the same spell.

**Problem:** The Spells tab shows the unprepared rituals of a spellbook. `spellBoxes` leaves out a ritual when the
same spell is already in the box of the class. With one caster class, this box also has the spells of items. An item
spell is never a ritual. So the item removes the ritual, and the wizard can cast the spell only with the item.

**Reproduce:** Use a copy of the synthetic fixtures.

1. Give the Wizard the feature "Ritual Adept", as `test/unit/spell-list.test.js` does.
2. Make "Veil" a ritual. Put it into the spellbook, but do not prepare it.
3. Call `spellBoxes`. The row has the origin "spellbook" and the usage "ritual".
4. Equip the "Ring of Test Veils", which gives the same spell. Call `spellBoxes` again.

Result: Only the row of the ring stays.

A test with a local 5etools copy shows the same for a 2024 Wizard with Detect Magic in the spellbook and an attuned
Wand of Magic Detection.

**Build:** A row that cannot be a ritual does not hide the ritual of the spellbook.

**Accept when:**

- In the case above, the tab shows the row of the ring and the ritual of the spellbook.
- A prepared ritual spell gets no second row from the spellbook.
- A unit test covers the case.

**Open points:**

1. For a 2014 Wizard, a spell of a species has the same effect, because `canRitual` refuses it. We found this in the
   code and did not test it. The fix must cover this case too.

**Start:** `shared/engine/spell-list.js` (`spellBoxes`, `onSheet`, line 142) and `shared/engine/casting.js`
(`canRitual`). The line numbers are for commit `52891cd`.

## Comments

2026-12-23:

- This ticket comes from a code review of the commits after `6717de8` up to `52891cd`.
- The probe is not in the repository.
- Done. Only a row that the character can cast as a ritual replaces the ritual of the book. This also covers a spell of a species for a 2014 Wizard.
