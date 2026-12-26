# The text of some magic variants shows a placeholder or a letter code (XS)

**Status:** done

**Category:** bug

**Blocked by:** None

**Value:** The text of a magic item has the name of the base item, and the damage type as a word.

**Problem:** `dataItem` replaces only `{=field}`. A placeholder with a modifier, such as `{=baseName/l}`, stays in the
text. A damage type goes into the text as its code, such as "S".

**Reproduce:** Open the details of an Arrow of Slaying (DMG) and of a Vicious Longsword (DMG).

Result: The first text shows `{=baseName/l}` and `{=baseName/a}`. The second one shows "S".

**Data:** Three variants: Arrow of Slaying (DMG), Vicious Weapon (DMG) and Vicious +1 Weapon (AI). Checked with a
local 5etools copy, version 2.42.0.

**Build:** Read the modifiers that official data uses, and write a damage type as a word. Leave no placeholder in the
text.

**Accept when:**

- The text of the affected variants has the name of the base item in lower case, with the correct article.
- A damage type is a word.
- An unknown placeholder from homebrew does not stop the app.

**Start:** `dataItem` in `shared/engine/items.js`.

## Comments

2026-12-25:

- This finding comes from the work on the tickets of `.scratch/magic-variants/`.

2026-12-26:

- The letters after the slash count from left to right, as in 5etools: `at` makes "An" of "Arrow".
- A placeholder without a value leaves the text, with the space before it. A weapon without a damage type then has "an extra 7 damage".
- A test with real data checks each variant with each of its base items.
