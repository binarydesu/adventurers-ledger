# A granted spell cannot use spell slots (M)

**Status:** done

**Category:** bug

**Blocked by:** None

**Value:** A player casts a spell of a species or a feat again after the free use.

**Problem:** Many species and feats give a spell with one free use per long rest. Their text also allows the use of
spell slots. The "Cast" dialog offers only the free use. After this use, it offers only the dice.

`castChoices` offers slots only for a chosen spell, or for a granted spell with the usage "always" or "known"
(`WITH_SLOTS`). A granted spell with a free use has the usage "longRest" or "shortRest". The data has no field that
allows the slots. Only the text says it.

The player can still set the slot mark by hand.

**Reproduce:** Use the synthetic fixtures. Give the species `testling|tst` the value
`additionalSpells = [{innate: {_: {daily: {1: ["veil|tst"]}}}}]`. Build a Wizard 3 of this species.

1. Call `castChoices` for "Veil". The result has only the free use, although the wizard has free slots.
2. Spend the free use and call it again. The result has only the choice "dice".

**Data:** Measured on 2026-12-23 with one local 5etools copy. A text search looked for "also cast" with "slots" in
one sentence.

| Entries with a limited spell | Total | Text also allows slots |
|---|---|---|
| Species | 45 | 29 |
| Feats | 55 | 44 |

Examples are the 2024 Tiefling and Elf, Magic Initiate, and Fey Touched. The other entries do not have this text. So
the app must not offer slots for each granted spell.

**Build:** The dialog also offers slots for a granted spell, if the text of its origin allows them.

**Accept when:**

- A 2024 Tiefling with spell slots can cast the granted spell with the free use or with a slot.
- After the free use, the slots are still there.
- The free use stays the first choice.
- A granted spell whose text does not name slots offers no slots.
- A unit test covers both cases with the synthetic fixtures.

**Open points:**

1. How does the engine know that slots are allowed? Proposal: it reads the text of the origin, as `ritualRule` and
   `attunementLimit` do. The other option is a list in `shared/engine/curated.js`.
2. The test "a granted spell with a use per long rest spends that use, not a slot" expects no slots
   (`test/unit/casting.test.js`). It must then cover an origin without the text.

**Start:** `shared/engine/casting.js` (`WITH_SLOTS`, line 14, and `slotsFit`, line 69),
`shared/engine/spell-list.js` (`grantUsage`) and `shared/engine/evaluate.js` (`applyAdditionalSpells`). The line
numbers are for commit `52891cd`.

## Comments

2026-12-23:

- This ticket comes from a code review of the commits after `6717de8` up to `52891cd`.
- The probe is not in the repository.
- Done. The engine reads the text of the origin (`allowsSlots` in `shared/engine/spell-list.js`), as the owner agreed.
- The first text search missed some wordings. The new rule allows slots for 39 of 45 species and 46 of 55 feats. We
  checked the names of the other entries. No text of them allows slots in general.
- The text counts for all spells of an entry with a free use. In the local copy, one feat (Inscription Adept, WoW)
  names two of its spells only outside the paragraph that allows slots.
- Not changed: 2014 warlock invocations such as "Mire the Mind" cost a warlock slot and also have one use per long
  rest. The dialog spends only the use.
