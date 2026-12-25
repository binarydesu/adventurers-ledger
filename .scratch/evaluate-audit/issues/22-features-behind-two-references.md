# Subclass features behind two references are missing (M)

**Status:** done

**Category:** bug

**Blocked by:** None

**Value:** The player sees all features of the subclass, and their numbers count.

**Problem:** A subclass feature can name other features with a reference, and these can name more. The engine reads
only the first step. The features of the second step are not in `result.features`. They give no armor class, no sense,
no counter and no other effect.

**Reproduce:** Evaluate `bard|xphb` 3 with the subclass `bard|xphb|dance|xphb`, Dexterity 14, Charisma 16 and no
armor. Evaluate `monk|xphb` 3 with `monk|xphb|shadow|xphb`.

Result: The bard has armor class 12. Correct is 15. The monk has no darkvision.

**Data:** 111 features in 46 subclasses are missing. The count includes the versions of a subclass for two classes.
Many of them are only text, for example the options of Channel Divinity of the 2014 paladin.

**Build:** Follow the references to the end. Give each feature only once. Stop at a loop.

**Accept when:**

- The bard has armor class 15, and the monk has the darkvision.
- A feature that two others name counts once.
- A feature that names itself does not stop `evaluate`.
- A feature that belongs to a choice, such as an armor model or a constellation, gives no permanent value.
- The ids of the Decisions and of the counters that exist today stay the same.
- A test in `test/realdata` finds no subclass feature that the engine does not reach.

**Start:** `processSubclass` and `collectRefs` in `shared/engine/evaluate.js`, and `fixedValues` in `shared/engine/text-grants.js`,
which knows features that depend on a choice.

## Comments

2026-12-25:

- Checked with a local 5etools copy, version 2.42.0.
- Look at classes too: `collectRefs` has the same limit there, but no official class needs it.
- The action list already reads the text of such features. An action must not be there twice after the change.
- This finding comes from the work on `.scratch/feature-uses/issues/01-counters-from-the-text.md`.
- Fixed. A feature that depends on a form or on a time gives no value, but it can have a counter. One of several
  features that the player picks at the table gives nothing. The engine marks both with `nested` and `state`.
- The armor class of the bard also needed a row in `AC_FORMULAS`. Classes stay as they are: `collectRefs` never read them.
